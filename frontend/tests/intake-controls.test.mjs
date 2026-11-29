import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function loadTs(relPath, mocks = {}) {
  const url = new URL(relPath, import.meta.url);
  const code = ts.transpileModule(readFileSync(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true },
  }).outputText;
  const mod = { exports: {} };
  runInNewContext(code, {
    exports: mod.exports,
    module: mod,
    Intl,
    Date,
    encodeURIComponent,
    setTimeout,
    clearTimeout,
    Event: class { constructor(type) { this.type = type; } },
    require: name => {
      if (name in mocks) return mocks[name];
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return mod.exports;
}

class FakeEmitter {
  values = [];
  emit(v) { this.values.push(v); }
}

const angularCoreMock = {
  ChangeDetectionStrategy: { OnPush: 0 },
  Component: () => v => v,
  Directive: () => v => v,
  ElementRef: class {},
  EventEmitter: FakeEmitter,
  HostListener: () => () => {},
  Input: () => () => {},
  Output: () => () => {},
  inject: () => ({ nativeElement: null }),
};

const { UnlockCodeInputComponent } = loadTs('../src/app/shared/components/unlock-code-input.component.ts', {
  '@angular/core': angularCoreMock,
  '@angular/forms': { FormsModule: class {} },
});

const { PickupTimePickerComponent } = loadTs('../src/app/shared/components/pickup-time-picker.component.ts', {
  '@angular/core': angularCoreMock,
  '@angular/forms': { FormsModule: class {} },
  './icon.component': { IconComponent: class {} },
});

test('UnlockCodeInputComponent serializes complex 3x3 patterns and restores them on load', () => {
  const control = new UnlockCodeInputComponent();
  control.setMode('pattern');
  control.onDotPointerDown({ preventDefault() {} }, 1);
  control.onDotPointerDown({ preventDefault() {} }, 5);
  control.onDotPointerDown({ preventDefault() {} }, 3);
  control.onDotPointerDown({ preventDefault() {} }, 8);
  assert.equal(control.valueChange.values.at(-1), 'PATRON:1-5-3-8');
  assert.equal(control.segments.length, 3);

  control.undoLastDot();
  assert.equal(control.valueChange.values.at(-1), 'PATRON:1-5-3');

  const restored = new UnlockCodeInputComponent();
  restored.value = 'PATRON:7-5-3-2-1';
  restored.ngOnChanges({ value: {} });
  assert.equal(restored.mode, 'pattern');
  assert.deepEqual([...restored.patternNodes], [7, 5, 3, 2, 1]);
  assert.equal(restored.stepOf(5), 2);
});

test('ClearZeroOnFocusDirective clears zero on focus and restores zero when left blank on blur', () => {
  const input = {
    value: '0',
    dispatched: [],
    dispatchEvent(evt) { this.dispatched.push(evt.type); },
  };
  const { ClearZeroOnFocusDirective } = loadTs('../src/app/shared/components/clear-zero-on-focus.directive.ts', {
    '@angular/core': { ...angularCoreMock, inject: () => ({ nativeElement: input }) },
  });
  const dir = new ClearZeroOnFocusDirective();
  dir.onFocus();
  assert.equal(input.value, '');
  dir.onBlur();
  assert.equal(input.value, '0');
  assert.deepEqual(input.dispatched, ['input']);

  input.value = '15.5';
  dir.onFocus();
  assert.equal(input.value, '15.5');
});

test('formatDeviceLabel, formatPickupEta and buildWhatsAppUrl handle counter card workflows', () => {
  const models = loadTs('../src/app/core/models/models.ts');
  const helpers = loadTs('../src/app/features/intakes/utils/intake-helpers.ts', {
    '../../../core/models': models,
  });

  assert.equal(models.formatDeviceLabel('Infinix', 'Infinix HOT 30i'), 'Infinix HOT 30i');
  assert.equal(models.formatDeviceLabel('Samsung', 'Galaxy A54'), 'Samsung Galaxy A54');

  const created = '2026-11-28T07:56:00Z'; // 2:56 a. m. America/Guayaquil
  const beforeDue = helpers.formatPickupEta(created, 'En 2 horas', 'in_repair', new Date('2026-11-28T08:30:00Z'));
  assert.equal(beforeDue.overdue, false);
  assert.match(beforeDue.label, /4:56/);

  const afterDue = helpers.formatPickupEta(created, 'En 2 horas', 'in_repair', new Date('2026-11-28T10:30:00Z'));
  assert.equal(afterDue.overdue, true);
  assert.match(afterDue.label, /vencido/);

  const readyNotOverdue = helpers.formatPickupEta(created, 'En 2 horas', 'ready', new Date('2026-11-28T10:30:00Z'));
  assert.equal(readyNotOverdue.overdue, false);

  const waUrl = helpers.buildWhatsAppUrl({
    code: 'ING-0001',
    device_label: 'Infinix HOT 30i',
    status: 'ready',
    customer_phone: '099 123 4567',
    total_cents: 1500,
    advance_cents: 0,
    balance_due_cents: 1500,
    refund_due_cents: 0,
  });
  assert.match(waUrl, /^https:\/\/wa\.me\/593991234567\?text=/);
  assert.match(decodeURIComponent(waUrl), /ING-0001/);
  assert.match(decodeURIComponent(waUrl), /listo para retirar/);
});

test('DeliverIntakeModalComponent keeps deliveredResult when parent refreshes the same intake', async () => {
  class ApiService {}
  class ModalLockService {}
  class ToastService {}
  class ChangeDetectorRef {}

  let deliverCalls = 0;
  const toasts = [];
  const sample = {
    id: 1,
    code: 'ING-0001',
    status: 'ready',
    pickup_by_third_party: false,
    pickup_person_name: '',
    customer_name: 'Geovanny',
    customer_id_number: '',
  };
  const updated = { ...sample, status: 'delivered' };
  const deps = new Map([
    [ApiService, { deliverIntake: async () => { deliverCalls++; return updated; }, workshopSettings: async () => ({}) }],
    [ModalLockService, { lock() {}, unlock() {} }],
    [ToastService, { show: m => toasts.push(m) }],
    [ChangeDetectorRef, { markForCheck() {} }],
  ]);

  const { DeliverIntakeModalComponent } = loadTs('../src/app/features/intakes/components/deliver-intake-modal.component.ts', {
    '@angular/core': { ...angularCoreMock, ChangeDetectorRef, inject: token => deps.get(token) },
    '@angular/forms': { FormsModule: class {} },
    '../../../core/models': { money: String },
    '../../../core/services': { ApiService, ModalLockService, ToastService },
    '../../../shared/components': { DialogSurfaceDirective: class {}, IconComponent: class {}, IntakePhotoComponent: class {} },
    '../utils/receipt-print': { printIntakeReceipt: () => true },
  });

  const modal = new DeliverIntakeModalComponent();
  modal.open = true;
  modal.intake = sample;
  modal.ngOnChanges({ open: { previousValue: false, currentValue: true }, intake: { previousValue: null, currentValue: sample } });

  await modal.confirmDeliver();
  assert.equal(deliverCalls, 1);
  assert.equal(modal.deliveredResult.status, 'delivered');

  // Simula al padre reemplazando [intake] con la respuesta entregada del mismo ID
  modal.intake = updated;
  modal.ngOnChanges({ intake: { previousValue: sample, currentValue: updated } });
  assert.equal(modal.deliveredResult.status, 'delivered');

  // Un segundo clic no debe volver a entregar ni emitir otro toast
  await modal.confirmDeliver();
  assert.equal(deliverCalls, 1);
  assert.equal(toasts.length, 1);
});

test('PickupTimePickerComponent stays disabled until activated and supports presets or custom hours/days', () => {
  const picker = new PickupTimePickerComponent();
  assert.equal(picker.enabled, false);

  picker.activate();
  assert.equal(picker.enabled, true);
  assert.equal(picker.valueChange.values.at(-1), 'En 1 hora');

  picker.customAmount = 3;
  picker.customUnit = 'horas';
  picker.applyCustomAmount(false);
  assert.equal(picker.valueChange.values.at(-1), 'En 3 horas');
  assert.equal(picker.committed.values.at(-1), 'En 1 hora'); // no dispara committed mientras escribe

  picker.applyCustomAmount(true);
  assert.equal(picker.committed.values.at(-1), 'En 3 horas'); // sí dispara al perder foco

  picker.customAmount = 1;
  picker.customUnit = 'días';
  picker.applyCustomAmount(true);
  assert.equal(picker.valueChange.values.at(-1), 'En 1 día');
  assert.equal(picker.committed.values.at(-1), 'En 1 día');

  picker.deactivate();
  assert.equal(picker.enabled, false);
  assert.equal(picker.valueChange.values.at(-1), '');
  assert.equal(picker.committed.values.at(-1), '');
});
