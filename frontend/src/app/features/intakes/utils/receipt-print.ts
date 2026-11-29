import { Capacitor } from '@capacitor/core';

import { localDate, money, ServiceIntake, WorkshopSettings } from '../../../core/models';

export type ReceiptFormat = '80mm' | 'a4';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function buildLineItems(intake: ServiceIntake): { description: string; qty: string; unit: string; total: string }[] {
  if (intake.billing_mode === 'review_only') {
    return [
      {
        description: 'Revisión y diagnóstico técnico (equipo no reparado)',
        qty: '1',
        unit: money(intake.review_fee_cents),
        total: money(intake.review_fee_cents),
      },
    ];
  }

  const lines: { description: string; qty: string; unit: string; total: string }[] = [];
  const activeParts = (intake.parts ?? []).filter(part => !part.released_at);
  for (const part of activeParts) {
    lines.push({
      description: part.part_variant ? `${part.part_name} (${part.part_variant})` : part.part_name,
      qty: String(part.quantity),
      unit: money(part.unit_price_cents),
      total: money(part.subtotal_cents),
    });
  }
  if (intake.labor_cents > 0 || !lines.length) {
    lines.push({
      description: 'Servicio técnico / Mano de obra',
      qty: '1',
      unit: money(intake.labor_cents),
      total: money(intake.labor_cents),
    });
  }
  return lines;
}

function pickupSummary(intake: ServiceIntake): string {
  if (intake.pickup_by_third_party) {
    const who = intake.pickup_person_name ? ` (${intake.pickup_person_name})` : '';
    return `Tercero con cédula del titular${who}`;
  }
  return 'Titular del equipo';
}

export function buildReceiptHtml(intake: ServiceIntake, settings: WorkshopSettings, format: ReceiptFormat): string {
  const shopName = escapeHtml(settings.shop_name || 'DawerTech');
  const shopRuc = escapeHtml(settings.shop_ruc || '');
  const shopAddress = escapeHtml(settings.shop_address || '');
  const shopPhone = escapeHtml(settings.shop_phone || '');
  const footer = escapeHtml(settings.receipt_footer || '');
  const code = escapeHtml(intake.code);
  const dateText = escapeHtml(localDate(intake.delivered_at || intake.updated_at || intake.created_at));
  const deviceLabel = escapeHtml(intake.device_label);
  const issue = escapeHtml(intake.customer_issue || '');
  const diagnosis = escapeHtml(intake.technical_notes || '');
  const customerName = escapeHtml(intake.customer_name || '');
  const customerId = escapeHtml(intake.customer_id_number || '');
  const pickup = escapeHtml(pickupSummary(intake));
  const pickupNotes = escapeHtml(intake.pickup_notes || '');
  const lines = buildLineItems(intake);

  const hasCustomer = Boolean(customerName || customerId);
  const hasAdvance = intake.advance_cents > 0;
  const totalText = escapeHtml(money(intake.total_cents));
  const advanceText = escapeHtml(money(intake.advance_cents));
  const balanceText = escapeHtml(money(intake.balance_due_cents));
  const refundText = escapeHtml(money(intake.refund_due_cents));

  if (format === '80mm') {
    const rowsHtml = lines
      .map(
        line => `
        <tr>
          <td class="col-qty">${escapeHtml(line.qty)}</td>
          <td class="col-desc">${escapeHtml(line.description)}</td>
          <td class="col-amt">${escapeHtml(line.total)}</td>
        </tr>`,
      )
      .join('');

    return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Comprobante ${code}</title>
<style>
  @page { size: 80mm auto; margin: 2mm; }
  * { box-sizing: border-box; color: #000 !important; }
  body {
    width: 74mm;
    margin: 0 auto;
    padding: 2mm 1mm 6mm;
    font-family: "Consolas", "Courier New", ui-monospace, monospace;
    font-size: 11px;
    line-height: 1.35;
    background: #fff;
  }
  .center { text-align: center; }
  .shop-name { font-size: 15px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.4px; }
  .doc-title { font-size: 12px; font-weight: 900; border-top: 1.5px dashed #000; border-bottom: 1.5px dashed #000; padding: 4px 0; margin: 6px 0; text-transform: uppercase; }
  .meta { font-size: 10.5px; margin-bottom: 6px; }
  .meta div { margin: 1.5px 0; }
  .rule { border-top: 1px dashed #000; margin: 6px 0; }
  .label { font-weight: 900; }
  table { width: 100%; border-collapse: collapse; margin: 4px 0; }
  th { text-align: left; font-size: 10px; border-bottom: 1px solid #000; padding: 3px 0; text-transform: uppercase; }
  td { padding: 3px 0; vertical-align: top; font-size: 10.5px; }
  .col-qty { width: 12%; font-weight: 700; }
  .col-desc { width: 62%; padding-right: 4px; word-break: break-word; }
  .col-amt, th.col-amt { width: 26%; text-align: right; white-space: nowrap; font-weight: 700; }
  .totals { width: 100%; margin-top: 4px; }
  .totals td { padding: 2px 0; }
  .totals .grand td { font-size: 13px; font-weight: 900; border-top: 1.5px solid #000; padding-top: 5px; }
  .footer { margin-top: 8px; padding-top: 6px; border-top: 1px dashed #000; font-size: 9.5px; text-align: center; }
</style>
</head>
<body>
  <div class="center">
    <div class="shop-name">${shopName}</div>
    ${shopRuc ? `<div>RUC: ${shopRuc}</div>` : ''}
    ${shopAddress ? `<div>${shopAddress}</div>` : ''}
    ${shopPhone ? `<div>Tel: ${shopPhone}</div>` : ''}
    <div class="doc-title">Comprobante de Servicio</div>
  </div>

  <div class="meta">
    <div><span class="label">Orden:</span> ${code}</div>
    <div><span class="label">Fecha:</span> ${dateText}</div>
    ${hasCustomer ? `
      ${customerName ? `<div><span class="label">Cliente:</span> ${customerName}</div>` : ''}
      ${customerId ? `<div><span class="label">Cédula:</span> ${customerId}</div>` : ''}
    ` : ''}
  </div>

  <div class="rule"></div>
  <div class="meta">
    <div><span class="label">Equipo:</span> ${deviceLabel}</div>
    ${issue ? `<div><span class="label">Falla:</span> ${issue}</div>` : ''}
    ${diagnosis ? `<div><span class="label">Trabajo:</span> ${diagnosis}</div>` : ''}
  </div>

  <table>
    <thead>
      <tr>
        <th class="col-qty">Cant</th>
        <th class="col-desc">Detalle</th>
        <th class="col-amt">Valor</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <table class="totals">
    <tr class="grand">
      <td>TOTAL</td>
      <td class="col-amt">${totalText}</td>
    </tr>
    ${hasAdvance ? `
      <tr>
        <td>Abono / adelanto</td>
        <td class="col-amt">- ${advanceText}</td>
      </tr>
      ${intake.refund_due_cents > 0 ? `
        <tr>
          <td class="label">DEVOLUCIÓN AL CLIENTE</td>
          <td class="col-amt">${refundText}</td>
        </tr>
      ` : `
        <tr>
          <td class="label">SALDO CANCELADO</td>
          <td class="col-amt">${balanceText}</td>
        </tr>
      `}
    ` : ''}
  </table>

  <div class="rule"></div>
  <div class="meta">
    <div><span class="label">Retiró:</span> ${pickup}</div>
    ${pickupNotes ? `<div>${pickupNotes}</div>` : ''}
  </div>

  ${footer ? `<div class="footer">${footer}</div>` : ''}
  <div class="center" style="margin-top:8px;font-size:10px;font-weight:700;">Gracias por su confianza</div>
</body>
</html>`;
  }

  // Formato A4 profesional de alto contraste
  const rowsHtml = lines
    .map(
      line => `
      <tr>
        <td>${escapeHtml(line.description)}</td>
        <td class="num">${escapeHtml(line.qty)}</td>
        <td class="num">${escapeHtml(line.unit)}</td>
        <td class="num strong">${escapeHtml(line.total)}</td>
      </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Comprobante ${code}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 0;
    color: #000;
    background: #fff;
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    font-size: 13px;
    line-height: 1.45;
  }
  .sheet { max-width: 182mm; margin: 0 auto; }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    padding-bottom: 14px;
    border-bottom: 3px solid #000;
    margin-bottom: 16px;
  }
  .shop-title { font-size: 24px; font-weight: 900; letter-spacing: -0.5px; margin: 0 0 4px; }
  .shop-meta { font-size: 12px; color: #222; }
  .order-box {
    border: 2.5px solid #000;
    padding: 10px 14px;
    text-align: right;
    min-width: 190px;
  }
  .order-tag { font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.8px; }
  .order-code { font-size: 20px; font-weight: 900; font-family: ui-monospace, Consolas, monospace; margin: 2px 0; }
  .order-date { font-size: 11px; color: #222; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 16px; }
  .panel { border: 2px solid #000; padding: 10px 12px; }
  .panel h3 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.7px; border-bottom: 1.5px solid #000; padding-bottom: 4px; }
  .field { margin: 3px 0; font-size: 12.5px; }
  .field strong { font-weight: 800; }
  table.items { width: 100%; border-collapse: collapse; border: 2px solid #000; margin-bottom: 16px; }
  table.items th {
    background: #111;
    color: #fff;
    text-align: left;
    padding: 8px 10px;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.6px;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  table.items td { padding: 9px 10px; border-bottom: 1.5px solid #000; }
  .num { text-align: right; white-space: nowrap; font-family: ui-monospace, Consolas, monospace; }
  .strong { font-weight: 800; }
  .summary-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 20px; margin-bottom: 24px; }
  .pickup-box { flex: 1; border: 2px solid #000; padding: 10px 12px; }
  .totals-box { width: 250px; border: 2.5px solid #000; padding: 10px 12px; }
  .tot-line { display: flex; justify-content: space-between; margin: 4px 0; font-size: 13px; }
  .tot-grand { border-top: 2px solid #000; padding-top: 6px; margin-top: 6px; font-size: 17px; font-weight: 900; }
  .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 36px; margin-top: 38px; margin-bottom: 18px; }
  .sig-line { border-top: 1.5px solid #000; padding-top: 6px; text-align: center; font-size: 11px; font-weight: 700; }
  .footer { border-top: 1.5px dashed #000; padding-top: 10px; font-size: 11px; color: #222; text-align: center; }
</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <h1 class="shop-title">${shopName}</h1>
        <div class="shop-meta">
          ${shopRuc ? `<div><strong>RUC:</strong> ${shopRuc}</div>` : ''}
          ${shopAddress ? `<div>${shopAddress}</div>` : ''}
          ${shopPhone ? `<div><strong>Teléfono:</strong> ${shopPhone}</div>` : ''}
        </div>
      </div>
      <div class="order-box">
        <div class="order-tag">Comprobante de Entrega</div>
        <div class="order-code">${code}</div>
        <div class="order-date">${dateText}</div>
      </div>
    </div>

    <div class="grid">
      <div class="panel">
        <h3>Datos del Equipo</h3>
        <div class="field"><strong>Modelo:</strong> ${deviceLabel}</div>
        ${intake.device_color ? `<div class="field"><strong>Color:</strong> ${escapeHtml(intake.device_color)}</div>` : ''}
        ${intake.device_imei ? `<div class="field"><strong>IMEI / Serie:</strong> ${escapeHtml(intake.device_imei)}</div>` : ''}
        ${issue ? `<div class="field"><strong>Falla reportada:</strong> ${issue}</div>` : ''}
        ${diagnosis ? `<div class="field"><strong>Diagnóstico / trabajo:</strong> ${diagnosis}</div>` : ''}
      </div>

      <div class="panel">
        <h3>Datos del Cliente</h3>
        ${hasCustomer ? `
          ${customerName ? `<div class="field"><strong>Nombre:</strong> ${customerName}</div>` : ''}
          ${customerId ? `<div class="field"><strong>Cédula:</strong> ${customerId}</div>` : ''}
          ${intake.customer_phone ? `<div class="field"><strong>Teléfono:</strong> ${escapeHtml(intake.customer_phone)}</div>` : ''}
        ` : `<div class="field">Consumidor final (sin datos registrados)</div>`}
        <div class="field" style="margin-top:8px;"><strong>Modalidad:</strong> ${intake.billing_mode === 'review_only' ? 'Solo revisión técnica' : 'Reparación'}</div>
      </div>
    </div>

    <table class="items">
      <thead>
        <tr>
          <th>Descripción</th>
          <th class="num" style="width:70px;">Cant.</th>
          <th class="num" style="width:110px;">P. Unit.</th>
          <th class="num" style="width:110px;">Subtotal</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="summary-row">
      <div class="pickup-box">
        <div class="field"><strong>Constancia de retiro:</strong> ${pickup}</div>
        ${pickupNotes ? `<div class="field">${pickupNotes}</div>` : ''}
      </div>

      <div class="totals-box">
        <div class="tot-line tot-grand" style="border-top:0;margin-top:0;padding-top:0;">
          <span>TOTAL</span>
          <span class="num">${totalText}</span>
        </div>
        ${hasAdvance ? `
          <div class="tot-line">
            <span>Abono / adelanto</span>
            <span class="num">- ${advanceText}</span>
          </div>
          ${intake.refund_due_cents > 0 ? `
            <div class="tot-line tot-grand">
              <span>Devolución</span>
              <span class="num">${refundText}</span>
            </div>
          ` : `
            <div class="tot-line tot-grand">
              <span>Saldo pagado</span>
              <span class="num">${balanceText}</span>
            </div>
          `}
        ` : ''}
      </div>
    </div>

    <div class="signatures">
      <div class="sig-line">Entregado por (${shopName})</div>
      <div class="sig-line">Recibí conforme (Cliente / Retira)</div>
    </div>

    ${footer ? `<div class="footer">${footer}</div>` : ''}
  </div>
</body>
</html>`;
}

export function printIntakeReceipt(intake: ServiceIntake, settings: WorkshopSettings, format: ReceiptFormat): boolean {
  const html = buildReceiptHtml(intake, settings, format);

  // En PC/navegador web imprimimos desde un iframe oculto para conservar @page exacto (80mm o A4).
  if (!Capacitor.isNativePlatform()) {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (doc && iframe.contentWindow) {
      doc.open();
      doc.write(html);
      doc.close();
      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } finally {
          setTimeout(() => iframe.remove(), 1500);
        }
      }, 120);
      return true;
    }
    iframe.remove();
  }

  // En Android nativo (Capacitor) o fallback, inyectar hoja de impresión en el propio DOM para el diálogo del sistema.
  const existing = document.getElementById('dt-print-sheet-host');
  existing?.remove();

  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const styleMatch = html.match(/<style[^>]*>([\s\S]*?)<\/style>/i);
  const host = document.createElement('div');
  host.id = 'dt-print-sheet-host';
  host.innerHTML = `${styleMatch ? `<style>${styleMatch[1]}</style>` : ''}${bodyMatch ? bodyMatch[1] : html}`;
  document.body.appendChild(host);

  const cleanup = () => {
    host.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  setTimeout(() => {
    window.print();
    setTimeout(cleanup, 4000);
  }, 80);
  return true;
}
