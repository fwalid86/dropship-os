import { useConfirmStore } from '../../stores/useConfirmStore';
import { ConfirmDialog } from './Primitives';

export function GlobalConfirmDialog() {
  const open = useConfirmStore((s) => s.open);
  const title = useConfirmStore((s) => s.title);
  const message = useConfirmStore((s) => s.message);
  const confirmLabel = useConfirmStore((s) => s.confirmLabel);
  const cancelLabel = useConfirmStore((s) => s.cancelLabel);
  const danger = useConfirmStore((s) => s.danger);
  const onConfirm = useConfirmStore((s) => s.onConfirm);
  const closeConfirm = useConfirmStore((s) => s.closeConfirm);

  return (
    <ConfirmDialog
      open={open}
      onClose={closeConfirm}
      onConfirm={() => {
        if (onConfirm) void onConfirm();
      }}
      title={title}
      message={message}
      confirmLabel={confirmLabel}
      cancelLabel={cancelLabel}
      danger={danger}
    />
  );
}
