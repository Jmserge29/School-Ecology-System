// =========================================================
// M5 · COMPOSTAJE, BITÁCORA DIARIA Y APLICACIONES (RF-26 … RF-30)
// =========================================================
import { esc, on, setLoading } from '../../shared/utils/dom.js';
import { formatDate, formatKg, todayISO, padConsecutivo } from '../../shared/utils/format.js';
import { isFutureDate, isPositive } from '../../shared/utils/validators.js';
import { icon } from '../../shared/icons.js';
import { statCard, badge, loader, errorState } from '../../shared/components/ui.js';
import { renderTable, renderPagination } from '../../shared/components/table.js';
import { openModal } from '../../shared/components/modal.js';
import { confirmDialog } from '../../shared/components/confirm.js';
import { toast, toastError } from '../../shared/components/toast.js';
import { renderFields, readForm, validateFields, showErrors } from '../../shared/components/form.js';
import {
  ESTADOS_COMPOST,
  CALIDAD_COMPOST,
  getRangosCompost,
  evaluarRangos,
  listarLotesCompost,
  listarOrganicoDisponible,
  guardarLoteCompost,
  cambiarEstadoLoteCompost,
  listarBitacora,
  registrarBitacora,
  eliminarBitacora,
  subirFotoCompost,
  obtenerUrlFotoCompost,
  listarAplicaciones,
  registrarAplicacion,
  listarCamas,
} from './huerto.service.js';

export async function openLoteCompostForm({ row = null, onSaved }) {
  let organicos;
  try {
    organicos = (await listarOrganicoDisponible()).filter((c) => c.activo || c.id === row?.categoria_id);
  } catch (err) {
    toastError(err);
    return;
  }
  if (!organicos.length) {
    toastError(new Error('No hay categorías orgánicas activas. Márcala como orgánica en Catálogos.'));
    return;
  }
  // Al editar, los kg del propio lote ya están descontados del inventario
  const disponible = (catId) => {
    const c = organicos.find((o) => o.id === catId);
    const propio = row && row.categoria_id === catId ? Number(row.kg_organico_ingresado || 0) : 0;
    return c ? c.kg_disponible + propio : 0;
  };
  // Un lote maduro o aplicado ya no cambia sus kg ni su categoría
  const soloLectura = !!row && row.estado !== 'activo';
  const fields = [
    {
      name: 'nombre',
      label: 'Nombre del lote de compost',
      type: 'text',
      required: true,
      placeholder: 'Ej. Compostera 1 · Octubre',
      maxLength: 100,
    },
    {
      name: 'fecha_inicio',
      label: 'Fecha de inicio',
      type: 'date',
      required: true,
      default: todayISO(),
      validate: (v) => (isFutureDate(v) ? 'La fecha no puede ser futura.' : null),
    },
    {
      name: 'categoria_id',
      label: 'Categoría orgánica (sale del inventario de M4)',
      type: 'select',
      required: !soloLectura,
      disabled: soloLectura,
      options: organicos.map((c) => ({ value: c.id, label: c.nombre })),
    },
    {
      name: 'kg_organico_ingresado',
      label: 'Residuo orgánico ingresado (kg)',
      type: 'number',
      required: !soloLectura,
      disabled: soloLectura,
      min: 0.1,
      step: 0.1,
      validate: (v, all) => {
        if (soloLectura) return null;
        if (!isPositive(v)) return 'Debe ser mayor a 0.';
        const max = disponible(all?.categoria_id);
        return Number(v) > max ? `Supera el disponible en inventario (${formatKg(max)}).` : null;
      },
    },
    {
      name: 'observaciones',
      label: 'Observaciones',
      type: 'textarea',
      full: true,
      rows: 2,
      maxLength: 400,
    },
  ];

  const m = openModal({
    title: row ? `Editar lote ${padConsecutivo(row.codigo)}` : 'Nuevo lote de compost',
    subtitle: 'Registra el ingreso de residuo orgánico a compostaje (RF-26).',
    content: `<form class="modal__form" novalidate>
      <div class="modal__body"><div class="form-grid">${renderFields(fields, row || { fecha_inicio: todayISO(), categoria_id: organicos[0].id })}</div>
        <p class="text-sm text-muted" data-disponible style="margin-top:8px"></p></div>
      <div class="modal__footer">
        <button type="button" class="btn btn--ghost" data-close>Cancelar</button>
        <button type="submit" class="btn btn--primary">${icon('check', 16)}Guardar</button>
      </div>
    </form>`,
  });

  const form = m.content.querySelector('form');
  const pintarDisponible = () => {
    m.content.querySelector('[data-disponible]').textContent = soloLectura
      ? 'El lote ya no está activo: sus kg y su categoría no se pueden cambiar.'
      : `Disponible en inventario: ${formatKg(disponible(form.elements.categoria_id.value))}`;
  };
  form.elements.categoria_id.addEventListener('change', pintarDisponible);
  pintarDisponible();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const values = readForm(form, fields);
    if (soloLectura) { delete values.categoria_id; delete values.kg_organico_ingresado; }
    const errors = validateFields(fields, values);
    if (!showErrors(form, errors)) return;

    const btn = form.querySelector('[type="submit"]');
    setLoading(btn, true);
    try {
      await guardarLoteCompost(values, row?.id || null);
      toast(row ? 'Lote actualizado' : 'Lote de compost creado', 'success');
      m.close();
      onSaved?.();
    } catch (err) {
      toastError(err);
      setLoading(btn, false);
    }
  });
}

export async function openBitacoraForm({ lotes = [], defaultLoteId = '', rangos, onSaved }) {
  const lotesDisponibles = lotes.filter((l) => l.estado !== 'aplicado');
  if (!lotesDisponibles.length) {
    toast('Primero crea un lote de compost activo o maduro.', 'warning');
    return;
  }

  const fields = [
    {
      name: 'lote_id',
      label: 'Lote de compost',
      type: 'select',
      required: true,
      options: lotesDisponibles.map((l) => ({ value: l.id, label: `${padConsecutivo(l.codigo)} · ${l.nombre}` })),
    },
    {
      name: 'fecha',
      label: 'Fecha de lectura',
      type: 'date',
      required: true,
      default: todayISO(),
      validate: (v) => (isFutureDate(v) ? 'La fecha no puede ser futura.' : null),
    },
    {
      name: 'origen',
      label: 'Origen de la lectura',
      type: 'select',
      required: true,
      default: 'manual',
      options: [
        { value: 'manual', label: 'Manual' },
        { value: 'sensor', label: 'Sensor' },
      ],
    },
    {
      name: 'calidad',
      label: 'Calidad percibida',
      type: 'select',
      required: true,
      default: 'buena',
      options: [
        { value: 'buena', label: 'Buena' },
        { value: 'regular', label: 'Regular' },
        { value: 'mala', label: 'Mala' },
      ],
    },
    {
      name: 'temperatura_c',
      label: 'Temperatura (°C)',
      type: 'number',
      step: 0.1,
      help: `Rango ideal: ${rangos.temperatura.min}–${rangos.temperatura.max} °C`,
    },
    {
      name: 'humedad_pct',
      label: 'Humedad (%)',
      type: 'number',
      min: 0,
      max: 100,
      step: 0.1,
      help: `Rango ideal: ${rangos.humedad.min}–${rangos.humedad.max}%`,
    },
    {
      name: 'ph',
      label: 'pH',
      type: 'number',
      min: 0,
      max: 14,
      step: 0.1,
      help: `Rango ideal: ${rangos.ph.min}–${rangos.ph.max}`,
    },
    {
      name: 'olor',
      label: 'Olor',
      type: 'text',
      placeholder: 'Ej. Tierra húmeda / Amoniaco',
      maxLength: 80,
    },
    {
      name: 'color',
      label: 'Color',
      type: 'text',
      placeholder: 'Ej. Café oscuro',
      maxLength: 80,
    },
    {
      name: 'volteo',
      label: 'Volteo',
      type: 'checkbox',
      checkboxLabel: 'Se realizó volteo',
    },
    {
      name: 'plagas',
      label: 'Plagas',
      type: 'checkbox',
      checkboxLabel: 'Presencia de plagas',
    },
    {
      name: 'observaciones',
      label: 'Observaciones',
      type: 'textarea',
      full: true,
      rows: 2,
      maxLength: 400,
    },
  ];

  const m = openModal({
    title: 'Registrar bitácora de compost',
    subtitle: 'Control diario de temperatura, humedad, pH, volteo y evidencia fotográfica.',
    content: `<form class="modal__form" novalidate>
      <div class="modal__body">
        <div class="form-grid">${renderFields(fields, { lote_id: defaultLoteId, fecha: todayISO(), origen: 'manual', calidad: 'buena' })}</div>
        <div class="field field--full" style="margin-top:12px">
          <label class="field__label" for="f-foto">Foto de evidencia (opcional)</label>
          <input class="input" id="f-foto" name="foto" type="file" accept="image/*" capture="environment">
          <span class="field__help">Puedes tomar una foto con la cámara o subir JPG/PNG (máx. 5 MB).</span>
        </div>
        <div data-slot="alerta-rangos"></div>
      </div>
      <div class="modal__footer">
        <button type="button" class="btn btn--ghost" data-close>Cancelar</button>
        <button type="submit" class="btn btn--primary">${icon('check', 16)}Guardar lectura</button>
      </div>
    </form>`,
  });

  const form = m.content.querySelector('form');
  const alertaSlot = m.content.querySelector('[data-slot="alerta-rangos"]');

  const actualizarAlertas = () => {
    const alertas = evaluarRangos(
      {
        temperatura_c: form.elements.temperatura_c.value,
        humedad_pct: form.elements.humedad_pct.value,
        ph: form.elements.ph.value,
      },
      rangos,
    );
    alertaSlot.innerHTML = alertas.length
      ? `<div class="hu-alert-box"><strong>Alerta de rango (RF-29):</strong> ${esc(alertas.join(' · '))}</div>`
      : '';
  };

  ['temperatura_c', 'humedad_pct', 'ph'].forEach((n) => {
    form.elements[n]?.addEventListener('input', actualizarAlertas);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const values = readForm(form, fields);
    const errors = validateFields(fields, values);
    if (!showErrors(form, errors)) return;

    const file = form.elements.foto?.files?.[0];
    if (file && file.size > 5 * 1024 * 1024) {
      toast('La foto supera los 5 MB permitidos.', 'error');
      return;
    }

    const btn = form.querySelector('[type="submit"]');
    setLoading(btn, true);
    try {
      let foto_ruta = null;
      if (file) foto_ruta = await subirFotoCompost(file, values.lote_id);
      await registrarBitacora({ ...values, foto_ruta });
      const alertas = evaluarRangos(values, rangos);
      toast(
        alertas.length ? 'Lectura guardada con alertas fuera de rango' : 'Lectura registrada en bitácora',
        alertas.length ? 'warning' : 'success',
      );
      m.close();
      onSaved?.();
    } catch (err) {
      toastError(err);
      setLoading(btn, false);
    }
  });
}

async function openAplicacionForm({ lotes = [], defaultLoteId = '', onSaved }) {
  let camas = [];
  try {
    camas = await listarCamas({ soloActivas: true });
  } catch (err) {
    toastError(err);
    return;
  }

  const lotesMaduros = lotes.filter((l) => l.estado !== 'activo');
  if (!lotesMaduros.length) {
    toast('No hay lotes maduros disponibles para aplicar.', 'warning');
    return;
  }
  if (!camas.length) {
    toast('Primero registra al menos una cama activa en la pestaña "Cultivos y camas".', 'warning');
    return;
  }

  const fields = [
    {
      name: 'lote_id',
      label: 'Lote de compost maduro',
      type: 'select',
      required: true,
      options: lotesMaduros.map((l) => ({ value: l.id, label: `${padConsecutivo(l.codigo)} · ${l.nombre}` })),
    },
    {
      name: 'cama_id',
      label: 'Cama del huerto',
      type: 'select',
      required: true,
      options: camas.map((c) => ({ value: c.id, label: c.nombre })),
    },
    {
      name: 'fecha',
      label: 'Fecha de aplicación',
      type: 'date',
      required: true,
      default: todayISO(),
      validate: (v) => (isFutureDate(v) ? 'La fecha no puede ser futura.' : null),
    },
    {
      name: 'kg',
      label: 'Cantidad aplicada (kg)',
      type: 'number',
      required: true,
      min: 0.1,
      step: 0.1,
      validate: (v) => (!isPositive(v) ? 'Debe ser mayor a 0.' : null),
    },
    {
      name: 'observaciones',
      label: 'Observaciones',
      type: 'textarea',
      full: true,
      rows: 2,
      maxLength: 300,
    },
  ];

  const m = openModal({
    title: 'Aplicar compost al huerto',
    subtitle: 'Registra el abono maduro aplicado a una cama o parcela (RF-30).',
    content: `<form class="modal__form" novalidate>
      <div class="modal__body"><div class="form-grid">${renderFields(fields, { lote_id: defaultLoteId, fecha: todayISO() })}</div></div>
      <div class="modal__footer">
        <button type="button" class="btn btn--ghost" data-close>Cancelar</button>
        <button type="submit" class="btn btn--primary">${icon('check', 16)}Registrar aplicación</button>
      </div>
    </form>`,
  });

  const form = m.content.querySelector('form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const values = readForm(form, fields);
    const errors = validateFields(fields, values);
    if (!showErrors(form, errors)) return;

    const btn = form.querySelector('[type="submit"]');
    setLoading(btn, true);
    try {
      await registrarAplicacion(values);
      toast('Aplicación de compost registrada', 'success');
      m.close();
      onSaved?.();
    } catch (err) {
      toastError(err);
      setLoading(btn, false);
    }
  });
}

export async function mountCompost(container, { ctx }) {
  const canGestionar = ctx.can('huerto.gestionar');
  const canRegistrar = ctx.can('huerto.registrar');
  let loteFiltro = '';
  let page = 1;
  const pageSize = 10;
  let lotes = [];
  let rangos = await getRangosCompost();

  container.innerHTML = `
    <div class="hu-stack">
      <div class="hu-kpis" data-slot="kpis"></div>

      <section class="card card--flush">
        <div class="card__head" style="padding:20px 20px 12px;flex-wrap:wrap">
          <div>
            <h2 class="card__title">Lotes de compost</h2>
            <p class="card__subtitle">Control de lotes desde el ingreso de orgánico hasta su aplicación (RF-26).</p>
          </div>
          ${canGestionar ? `<button class="btn btn--primary" data-action="nuevo-lote">${icon('plus', 16)}Nuevo lote</button>` : ''}
        </div>
        <div data-slot="lotes">${loader()}</div>
      </section>

      <section class="card card--flush">
        <div class="card__head" style="padding:20px 20px 12px;flex-wrap:wrap">
          <div>
            <h2 class="card__title">Bitácora diaria de compostaje</h2>
            <p class="card__subtitle">Lecturas manuales o de sensores con alertas automáticas de rango (RF-27 a RF-29).</p>
          </div>
          ${canRegistrar ? `<button class="btn btn--primary" data-action="nueva-bitacora">${icon('plus', 16)}Registrar lectura</button>` : ''}
        </div>
        <div class="toolbar" style="padding:0 20px 16px">
          <div class="field">
            <select class="input input--sm" data-filtro="loteId" aria-label="Filtrar por lote">
              <option value="">Todos los lotes</option>
            </select>
          </div>
        </div>
        <div data-slot="bitacora">${loader()}</div>
        <div data-slot="bitacora-pag"></div>
      </section>

      <section class="card card--flush">
        <div class="card__head" style="padding:20px 20px 12px;flex-wrap:wrap">
          <div>
            <h2 class="card__title">Aplicaciones de compost al huerto</h2>
            <p class="card__subtitle">Historial de abono maduro aplicado a las camas (RF-30).</p>
          </div>
          ${canGestionar ? `<button class="btn btn--outline" data-action="nueva-aplicacion">${icon('sprout', 16)}Aplicar compost</button>` : ''}
        </div>
        <div data-slot="aplicaciones">${loader()}</div>
      </section>
    </div>`;

  const kpisSlot = container.querySelector('[data-slot="kpis"]');
  const lotesSlot = container.querySelector('[data-slot="lotes"]');
  const bitacoraSlot = container.querySelector('[data-slot="bitacora"]');
  const bitacoraPagSlot = container.querySelector('[data-slot="bitacora-pag"]');
  const aplicacionesSlot = container.querySelector('[data-slot="aplicaciones"]');
  const loteSelect = container.querySelector('[data-filtro="loteId"]');

  async function cargarBitacora() {
    bitacoraSlot.innerHTML = loader();
    try {
      const { rows, total } = await listarBitacora({ loteId: loteFiltro, page, pageSize });
      const columns = [
        { label: 'Fecha', render: (r) => formatDate(r.fecha) },
        { label: 'Lote', render: (r) => (r.lote ? `${padConsecutivo(r.lote.codigo)} · ${esc(r.lote.nombre)}` : '—') },
        {
          label: 'Origen',
          render: (r) => badge(r.origen === 'sensor' ? 'Sensor' : 'Manual', r.origen === 'sensor' ? 'info' : 'neutral'),
        },
        {
          label: 'Temp.',
          align: 'right',
          render: (r) => {
            if (r.temperatura_c === null) return '—';
            const warn = r.temperatura_c < rangos.temperatura.min || r.temperatura_c > rangos.temperatura.max;
            return `<span class="${warn ? 'hu-metric--warn' : ''}">${r.temperatura_c} °C</span>`;
          },
        },
        {
          label: 'Humedad',
          align: 'right',
          render: (r) => {
            if (r.humedad_pct === null) return '—';
            const warn = r.humedad_pct < rangos.humedad.min || r.humedad_pct > rangos.humedad.max;
            return `<span class="${warn ? 'hu-metric--warn' : ''}">${r.humedad_pct}%</span>`;
          },
        },
        {
          label: 'pH',
          align: 'right',
          render: (r) => {
            if (r.ph === null) return '—';
            const warn = r.ph < rangos.ph.min || r.ph > rangos.ph.max;
            return `<span class="${warn ? 'hu-metric--warn' : ''}">${r.ph}</span>`;
          },
        },
        {
          label: 'Estado / Alertas',
          render: (r) => {
            const alertas = evaluarRangos(r, rangos);
            const cal = CALIDAD_COMPOST[r.calidad] || { label: r.calidad, tone: 'neutral' };
            return `<div class="row" style="gap:4px;flex-wrap:wrap">
              ${badge(cal.label, cal.tone)}
              ${r.volteo ? badge('Volteo', 'info') : ''}
              ${r.plagas ? badge('Plagas', 'danger') : ''}
              ${alertas.length ? `<span title="${esc(alertas.join(' | '))}">${badge('Fuera de rango', 'warning')}</span>` : ''}
            </div>`;
          },
        },
        {
          label: 'Foto',
          align: 'center',
          render: (r) =>
            r.foto_ruta
              ? `<button class="icon-btn icon-btn--sm icon-btn--plain" data-action="ver-foto" data-ruta="${esc(r.foto_ruta)}" title="Ver foto">${icon('image', 16)}</button>`
              : '—',
        },
      ];

      if (canGestionar) {
        columns.push({
          label: '',
          className: 'col-actions',
          render: (r) => `<button class="icon-btn icon-btn--sm icon-btn--plain" data-action="eliminar-bitacora" data-id="${r.id}" title="Eliminar">${icon('trash', 15)}</button>`,
        });
      }

      bitacoraSlot.innerHTML = renderTable({
        columns,
        rows,
        empty: {
          icon: 'thermometer',
          title: 'Sin lecturas en la bitácora',
          text: canRegistrar ? 'Registra la primera lectura diaria del compost.' : '',
        },
      });
      bitacoraPagSlot.innerHTML = renderPagination({ page, pageSize, total });
      return rows;
    } catch (err) {
      bitacoraSlot.innerHTML = errorState(err);
      bitacoraPagSlot.innerHTML = '';
      return [];
    }
  }

  async function cargarTodo() {
    try {
      const [lotesData, aplicacionesData] = await Promise.all([
        listarLotesCompost(),
        listarAplicaciones(),
      ]);
      lotes = lotesData;

      const prevFiltro = loteFiltro;
      loteSelect.innerHTML = `<option value="">Todos los lotes</option>` +
        lotes.map((l) => `<option value="${esc(l.id)}" ${l.id === prevFiltro ? 'selected' : ''}>${esc(padConsecutivo(l.codigo))} · ${esc(l.nombre)}</option>`).join('');

      const activos = lotes.filter((l) => l.estado === 'activo').length;
      const maduros = lotes.filter((l) => l.estado === 'maduro').length;
      const kgOrg = lotes.reduce((s, l) => s + Number(l.kg_organico_ingresado || 0), 0);
      const kgAplicado = aplicacionesData.reduce((s, a) => s + Number(a.kg || 0), 0);

      kpisSlot.innerHTML = `
        ${statCard({ icon: 'refresh', value: String(activos), label: 'Lotes activos' })}
        ${statCard({ icon: 'check-circle', value: String(maduros), label: 'Lotes maduros listos' })}
        ${statCard({ icon: 'leaf', value: formatKg(kgOrg), label: 'Orgánico en compostaje' })}
        ${statCard({ icon: 'sprout', value: formatKg(kgAplicado), label: 'Compost aplicado', accent: true })}
      `;

      const lotesCols = [
        { label: 'Código', render: (r) => `<strong>${padConsecutivo(r.codigo)}</strong>` },
        { label: 'Nombre', key: 'nombre' },
        { label: 'Inicio', render: (r) => formatDate(r.fecha_inicio) },
        { label: 'Orgánico ingresado', align: 'right', render: (r) => formatKg(r.kg_organico_ingresado) },
        {
          label: 'Estado',
          render: (r) => {
            const st = ESTADOS_COMPOST[r.estado] || { label: r.estado, tone: 'neutral' };
            return badge(st.label, st.tone);
          },
        },
      ];
      if (canGestionar) {
        lotesCols.push({
          label: '',
          className: 'col-actions',
          render: (r) => `<div class="row" style="justify-content:flex-end;gap:4px">
            <button class="icon-btn icon-btn--sm icon-btn--plain" data-action="editar-lote" data-id="${r.id}" title="Editar">${icon('edit', 15)}</button>
            ${r.estado === 'activo' ? `<button class="btn btn--outline btn--sm" data-action="madurar" data-id="${r.id}">Marcar maduro</button>` : ''}
            ${r.estado === 'maduro' ? `<button class="btn btn--outline btn--sm" data-action="marcar-aplicado" data-id="${r.id}">Marcar aplicado</button>` : ''}
          </div>`,
        });
      }
      lotesSlot.innerHTML = renderTable({
        columns: lotesCols,
        rows: lotes,
        empty: { icon: 'leaf', title: 'Aún no hay lotes de compost', text: canGestionar ? 'Crea el primer lote de compostaje.' : '' },
      });

      aplicacionesSlot.innerHTML = renderTable({
        columns: [
          { label: 'Fecha', render: (r) => formatDate(r.fecha) },
          { label: 'Lote', render: (r) => (r.lote ? `${padConsecutivo(r.lote.codigo)} · ${esc(r.lote.nombre)}` : '—') },
          { label: 'Cama del huerto', render: (r) => esc(r.cama?.nombre || '—') },
          { label: 'Cantidad', align: 'right', render: (r) => `<strong>${formatKg(r.kg)}</strong>` },
          { label: 'Observaciones', render: (r) => esc(r.observaciones || '—') },
        ],
        rows: aplicacionesData,
        empty: { icon: 'sprout', title: 'Sin aplicaciones registradas', text: 'Aplica compost maduro a las camas del huerto.' },
      });

      await cargarBitacora();
    } catch (err) {
      lotesSlot.innerHTML = errorState(err);
    }
  }

  container.querySelector('[data-action="nuevo-lote"]')?.addEventListener('click', () => {
    openLoteCompostForm({ onSaved: cargarTodo });
  });
  container.querySelector('[data-action="nueva-bitacora"]')?.addEventListener('click', () => {
    openBitacoraForm({ lotes, defaultLoteId: loteFiltro, rangos, onSaved: cargarTodo });
  });
  container.querySelector('[data-action="nueva-aplicacion"]')?.addEventListener('click', () => {
    openAplicacionForm({ lotes, onSaved: cargarTodo });
  });

  loteSelect.addEventListener('change', () => {
    loteFiltro = loteSelect.value;
    page = 1;
    cargarBitacora();
  });

  on(bitacoraPagSlot, 'click', '[data-page]', (e, btn) => {
    const p = Number(btn.dataset.page);
    if (p > 0) {
      page = p;
      cargarBitacora();
    }
  });

  on(lotesSlot, 'click', '[data-action]', async (e, btn) => {
    const row = lotes.find((r) => r.id === btn.dataset.id);
    if (!row) return;
    if (btn.dataset.action === 'editar-lote') {
      openLoteCompostForm({ row, onSaved: cargarTodo });
      return;
    }
    const nextEstado = btn.dataset.action === 'madurar' ? 'maduro' : btn.dataset.action === 'marcar-aplicado' ? 'aplicado' : null;
    if (!nextEstado) return;
    const ok = await confirmDialog({
      title: `¿Marcar lote ${padConsecutivo(row.codigo)} como "${ESTADOS_COMPOST[nextEstado].label}"?`,
      message: nextEstado === 'maduro' ? 'Quedará habilitado para aplicarse en las camas del huerto.' : 'El lote quedará cerrado como aplicado.',
      confirmText: 'Confirmar',
    });
    if (!ok) return;
    try {
      await cambiarEstadoLoteCompost(row.id, nextEstado);
      toast('Estado del lote actualizado', 'success');
      cargarTodo();
    } catch (err) {
      toastError(err);
    }
  });

  on(bitacoraSlot, 'click', '[data-action]', async (e, btn) => {
    if (btn.dataset.action === 'ver-foto') {
      try {
        const url = await obtenerUrlFotoCompost(btn.dataset.ruta);
        openModal({
          title: 'Evidencia de bitácora',
          content: `<div class="modal__body"><img class="hu-photo-preview" src="${esc(url)}" alt="Foto de compost"></div>`,
        });
      } catch (err) {
        toastError(err);
      }
      return;
    }
    if (btn.dataset.action === 'eliminar-bitacora') {
      const ok = await confirmDialog({
        title: '¿Eliminar lectura de bitácora?',
        message: 'Esta acción no se puede deshacer.',
        confirmText: 'Eliminar',
        danger: true,
      });
      if (!ok) return;
      try {
        await eliminarBitacora(btn.dataset.id);
        toast('Lectura eliminada', 'success');
        cargarBitacora();
      } catch (err) {
        toastError(err);
      }
    }
  });

  await cargarTodo();
  return { recargar: cargarTodo };
}
