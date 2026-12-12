import { create } from 'zustand';
import {
  closeConfirmState,
  ConfirmDialogOptions,
  ConfirmDialogState,
  createInitialConfirmState,
  openConfirmState,
} from '../utils/confirmDialog';

interface ConfirmStore extends ConfirmDialogState {
  requestConfirm: (options: ConfirmDialogOptions) => void;
  closeConfirm: () => void;
}

export const useConfirmStore = create<ConfirmStore>((set) => ({
  ...createInitialConfirmState(),
  requestConfirm: (options) => set(openConfirmState(options)),
  closeConfirm: () => set(closeConfirmState()),
}));

export function requestConfirm(options: ConfirmDialogOptions): void {
  useConfirmStore.getState().requestConfirm(options);
}
