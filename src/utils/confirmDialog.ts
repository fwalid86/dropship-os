export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => unknown;
}

export interface ConfirmDialogState {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger: boolean;
  onConfirm: (() => unknown) | null;
}

export function createInitialConfirmState(): ConfirmDialogState {
  return {
    open: false,
    title: '',
    message: '',
    confirmLabel: 'Konfirmasi',
    cancelLabel: 'Batal',
    danger: false,
    onConfirm: null,
  };
}

export function openConfirmState(options: ConfirmDialogOptions): ConfirmDialogState {
  return {
    open: true,
    title: options.title,
    message: options.message,
    confirmLabel: options.confirmLabel || 'Konfirmasi',
    cancelLabel: options.cancelLabel || 'Batal',
    danger: Boolean(options.danger),
    onConfirm: options.onConfirm,
  };
}

export function closeConfirmState(): ConfirmDialogState {
  return createInitialConfirmState();
}

export function executeConfirmTransition(state: ConfirmDialogState): {
  nextState: ConfirmDialogState;
  callback: (() => unknown) | null;
} {
  if (!state.open || !state.onConfirm) {
    return { nextState: closeConfirmState(), callback: null };
  }
  return {
    nextState: closeConfirmState(),
    callback: state.onConfirm,
  };
}
