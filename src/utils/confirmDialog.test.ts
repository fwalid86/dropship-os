import test from 'node:test';
import assert from 'node:assert/strict';
import {
  closeConfirmState,
  createInitialConfirmState,
  executeConfirmTransition,
  openConfirmState,
} from './confirmDialog';

test('confirm dialog starts closed and opens with expected metadata and callback', () => {
  const initial = createInitialConfirmState();
  assert.equal(initial.open, false);
  assert.equal(initial.onConfirm, null);

  let called = false;
  const opened = openConfirmState({
    title: 'Batalkan Pesanan',
    message: 'Yakin ingin membatalkan pesanan ORD-001?',
    confirmLabel: 'Ya, Batalkan',
    danger: true,
    onConfirm: () => {
      called = true;
    },
  });

  assert.equal(opened.open, true);
  assert.equal(opened.title, 'Batalkan Pesanan');
  assert.equal(opened.confirmLabel, 'Ya, Batalkan');
  assert.equal(opened.cancelLabel, 'Batal');
  assert.equal(opened.danger, true);
  assert.equal(called, false);
});

test('cancelling confirm dialog resets state without invoking callback', () => {
  let called = false;
  const opened = openConfirmState({
    title: 'Hapus Item',
    message: 'Hapus item ini?',
    danger: true,
    onConfirm: () => {
      called = true;
    },
  });

  const cancelled = closeConfirmState();
  assert.equal(opened.open, true);
  assert.equal(cancelled.open, false);
  assert.equal(cancelled.onConfirm, null);
  assert.equal(called, false);
});

test('confirming closes state first and returns callback for execution', () => {
  let executions = 0;
  const opened = openConfirmState({
    title: 'Simpan Perubahan',
    message: 'Terapkan perubahan data?',
    onConfirm: () => {
      executions += 1;
    },
  });

  const { nextState, callback } = executeConfirmTransition(opened);
  assert.equal(nextState.open, false);
  assert.equal(nextState.onConfirm, null);
  assert.ok(callback);
  callback();
  assert.equal(executions, 1);

  const duplicate = executeConfirmTransition(nextState);
  assert.equal(duplicate.callback, null);
  assert.equal(executions, 1);
});
