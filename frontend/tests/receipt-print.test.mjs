import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const receiptUrl = new URL('../src/app/features/intakes/utils/receipt-print.ts', import.meta.url);
const modelsUrl = new URL('../src/app/core/models/models.ts', import.meta.url);

function loadModule(url, mocks = {}) {
  const code = ts.transpileModule(readFileSync(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  runInNewContext(code, {
    exports: mod.exports,
    module: mod,
    Intl,
    Date,
    require: name => {
      if (name in mocks) return mocks[name];
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return mod.exports;
}

const models = loadModule(modelsUrl);
const receipt = loadModule(receiptUrl, {
  '@capacitor/core': { Capacitor: { isNativePlatform: () => false } },
  '../../../core/models': models,
});

const settings = {
  shop_name: 'Taller DawerTech',
  shop_ruc: '0991234567001',
  shop_address: 'Av. Principal 123',
  shop_phone: '0990001111',
  receipt_footer: 'Presentar cédula del titular para retirar.',
  default_review_fee_cents: 500,
  updated_at: '2026-11-28T05:00:00Z',
};

const baseIntake = {
  id: 1,
  code: 'ING-0001',
  status: 'delivered',
  billing_mode: 'repair',
  device_id: 10,
  device_label: 'Samsung Galaxy A54',
  device_color: 'Negro',
  device_imei: '',
  device_passcode: '',
  customer_name: '',
  customer_id_number: '',
  customer_phone: '',
  customer_issue: 'No carga',
  technical_notes: 'Cambio de pin',
  estimated_pickup_note: '',
  preset_id: null,
  labor_cents: 1500,
  review_fee_cents: 500,
  advance_cents: 1000,
  parts_total_cents: 800,
  total_cents: 2300,
  balance_due_cents: 1300,
  refund_due_cents: 0,
  pickup_by_third_party: false,
  pickup_person_name: '',
  pickup_notes: '',
  active_parts_count: 1,
  id_photo_id: null,
  evidence_count: 2,
  id_photo_count: 1,
  pickup_photo_count: 0,
  created_at: '2026-11-28T05:00:00Z',
  updated_at: '2026-11-28T06:00:00Z',
  delivered_at: '2026-11-28T06:00:00Z',
  parts: [
    {
      id: 1,
      part_id: 5,
      part_sku: 'PIN-A54',
      part_name: 'Pin de carga USB-C',
      part_variant: 'Original',
      quantity: 1,
      unit_price_cents: 800,
      subtotal_cents: 800,
      released_at: null,
      created_at: '2026-11-28T05:10:00Z',
    },
  ],
  photos: [],
};

test('80mm repair receipt includes parts + labor, omits optional customer fields when empty, and never charges review fee', () => {
  const html = receipt.buildReceiptHtml(baseIntake, settings, '80mm');
  assert.match(html, /@page\s*\{\s*size:\s*80mm auto/);
  assert.match(html, /ING-0001/);
  assert.match(html, /Pin de carga USB-C \(Original\)/);
  assert.match(html, /Servicio técnico \/ Mano de obra/);
  assert.doesNotMatch(html, /Revisión y diagnóstico técnico/);
  assert.doesNotMatch(html, /Cliente:/);
  assert.doesNotMatch(html, /Cédula:/);
  assert.match(html, /SALDO CANCELADO/);
});

test('A4 review_only receipt charges only review fee, shows refund if advance exceeds total, and escapes HTML', () => {
  const html = receipt.buildReceiptHtml(
    {
      ...baseIntake,
      billing_mode: 'review_only',
      customer_name: '<script>alert(1)</script>',
      customer_id_number: '0911122233',
      advance_cents: 1000,
      total_cents: 500,
      balance_due_cents: 0,
      refund_due_cents: 500,
      pickup_by_third_party: true,
      pickup_person_name: 'Ana',
      parts: [{ ...baseIntake.parts[0], released_at: '2026-11-28T05:30:00Z' }],
    },
    settings,
    'a4',
  );
  assert.match(html, /@page\s*\{\s*size:\s*A4/);
  assert.match(html, /Revisión y diagnóstico técnico/);
  assert.doesNotMatch(html, /Pin de carga USB-C/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /Devolución/);
  assert.match(html, /Tercero con cédula del titular \(Ana\)/);
});
