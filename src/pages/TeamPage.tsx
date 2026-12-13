import { useMemo, useState } from 'react';
import { Check, Lock, Plus, ShieldCheck } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { requestConfirm } from '../stores/useConfirmStore';
import { NavPage, TeamRole, TeamTask } from '../types/domain';
import { addDaysToDateKey, getJakartaTodayKey } from '../utils/dateUtils';
import { formatDateID } from '../utils/formatters';
import { ROLE_PERMISSION_MATRIX } from '../utils/rbac';
import {
  formatPriorityLabel,
  formatTeamMemberStatusLabel,
} from '../utils/processFlow';
import { Button, Modal, SectionHeader, Surface } from '../components/ui/Primitives';
import { AuditLogAndApprovalPanel } from '../components/operations/AuditLogAndApprovalPanel';

const ROLES_LIST: TeamRole[] = [
  'Owner',
  'Finance Officer',
  'Operations Lead',
  'CS & Order Admin',
  'Marketing Specialist',
];

export function TeamPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const teamMembers = useAppStore((s) => s.teamMembers);
  const tasks = useAppStore((s) => s.tasks);
  const events = useAppStore((s) => s.events);
  const activeRole = useAppStore((s) => s.activeRole);
  const activeOperatorName = useAppStore((s) => s.activeOperatorName);
  const switchActiveRole = useAppStore((s) => s.switchActiveRole);
  const addTask = useAppStore((s) => s.addTask);
  const updateTaskStatus = useAppStore((s) => s.updateTaskStatus);
  const setActivePage = useAppStore((s) => s.setActivePage);

  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assigneeId, setAssigneeId] = useState(teamMembers[0]?.id || 'tm-1');
  const [priority, setPriority] = useState<TeamTask['priority']>('MEDIUM');
  const [dueDate, setDueDate] = useState(() => addDaysToDateKey(getJakartaTodayKey(), 2));
  const [relatedModule, setRelatedModule] = useState<NavPage>('orders');

  const bizMembers = useMemo(
    () => teamMembers.filter((m) => m.businessId === activeBusinessId),
    [teamMembers, activeBusinessId]
  );
  const bizTasks = useMemo(
    () => tasks.filter((t) => t.businessId === activeBusinessId),
    [tasks, activeBusinessId]
  );

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const member = teamMembers.find((m) => m.id === assigneeId) || teamMembers[0];
    const nextTask = {
      title: title.trim(),
      description: description.trim(),
      assigneeId: member.id,
      assigneeName: member.name,
      priority,
      status: 'TODO' as const,
      dueDate,
      relatedModule,
    };
    requestConfirm({
      title: 'Buat Tugas Tim Baru?',
      message: `Tugas "${nextTask.title}" akan ditugaskan kepada ${nextTask.assigneeName} dengan tenggat ${dueDate}.`,
      confirmLabel: 'Ya, Simpan Tugas',
      onConfirm: () => {
        addTask(nextTask);
        setModalOpen(false);
        setTitle('');
        setDescription('');
      },
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Manajemen Tim, Tugas &amp; Hak Akses (RBAC)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Atur operator aktif &amp; batasan hak akses per peran agar pengesahan mutasi dan laporan laba tetap aman.
          </p>
        </div>
        <Button size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="w-3.5 h-3.5" />
          <span>Tambah Tugas</span>
        </Button>
      </div>

      {/* Role-Based Access Control Switcher & Matrix */}
      <Surface className="p-4 space-y-4" data-testid="rbac-matrix-card">
        <SectionHeader
          title="Kendali Akses Peran Aktif (Role-Based Access Control)"
          subtitle={`Operator aktif saat ini: ${activeOperatorName} (${activeRole})`}
        />
        <div className="flex flex-wrap gap-2">
          {ROLES_LIST.map((role) => {
            const isSelected = activeRole === role;
            return (
              <button
                key={role}
                type="button"
                onClick={() => {
                  if (role === activeRole) return;
                  requestConfirm({
                    title: `Ubah Peran ke ${role}?`,
                    message: `Hak akses dan batas otorisasi sistem akan mengikuti peran ${role}.`,
                    confirmLabel: 'Ya, Ubah Peran',
                    onConfirm: () => switchActiveRole(role),
                  });
                }}
                data-testid={`switch-role-${role}`}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-blue-400'
                }`}
              >
                {role}
              </button>
            );
          })}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2 pr-3">Peran</th>
                <th className="py-2 px-2 text-center">Sahkan Mutasi</th>
                <th className="py-2 px-2 text-center">Lihat Laba Bersih</th>
                <th className="py-2 px-2 text-center">Catat RTS / PO</th>
                <th className="py-2 px-2 text-center">Restore JSON</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {ROLES_LIST.map((r) => {
                const p = ROLE_PERMISSION_MATRIX[r];
                const isCurrent = r === activeRole;
                return (
                  <tr
                    key={r}
                    className={isCurrent ? 'bg-blue-50/60 dark:bg-blue-950/20 font-medium' : ''}
                  >
                    <td className="py-2 pr-3">
                      <div className="flex items-center gap-1.5">
                        {isCurrent && <ShieldCheck className="w-3.5 h-3.5 text-blue-500 shrink-0" />}
                        <span>{p.role}</span>
                      </div>
                    </td>
                    <td className="py-2 px-2 text-center">
                      {p.canConfirmPaymentClaim ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500 inline" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-slate-400 inline" />
                      )}
                    </td>
                    <td className="py-2 px-2 text-center">
                      {p.canViewNetProfit ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500 inline" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-slate-400 inline" />
                      )}
                    </td>
                    <td className="py-2 px-2 text-center">
                      {p.canRecordRtsLoss || p.canManageFulfillment ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500 inline" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-slate-400 inline" />
                      )}
                    </td>
                    <td className="py-2 px-2 text-center">
                      {p.canRestoreBackup ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500 inline" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-slate-400 inline" />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Surface>

      {/* Approval Gates & Immutable Audit Log */}
      <AuditLogAndApprovalPanel />

      {/* Team Members */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {bizMembers.map((m) => (
          <Surface key={m.id} className="p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-sm">{m.name}</div>
              <span className="text-[11px] text-slate-400">
                {formatTeamMemberStatusLabel(m.status)}
              </span>
            </div>
            <div className="text-xs text-blue-600 dark:text-blue-400">{m.role}</div>
            <div className="text-[11px] text-slate-400">{m.email}</div>
            <div className="text-[11px] text-slate-400 font-mono">{m.phone}</div>
            <Button
              size="sm"
              variant={activeOperatorName === m.name && activeRole === m.role ? 'primary' : 'secondary'}
              onClick={() => {
                if (activeOperatorName === m.name && activeRole === m.role) return;
                requestConfirm({
                  title: `Bertugas sebagai ${m.name}?`,
                  message: `Operator aktif akan diganti ke ${m.name} dengan peran ${m.role}.`,
                  confirmLabel: 'Ya, Ganti Operator',
                  onConfirm: () => switchActiveRole(m.role, m.name),
                });
              }}
              className="w-full mt-1"
            >
              {activeOperatorName === m.name && activeRole === m.role
                ? 'Sedang Bertugas'
                : 'Bertugas sebagai Akun Ini'}
            </Button>
          </Surface>
        ))}
      </div>

      {/* Tasks & Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Surface className="xl:col-span-2 p-4 space-y-3">
          <SectionHeader title="Daftar Tugas Tim" />
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {bizTasks.map((t) => (
              <div key={t.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="font-semibold text-sm">{t.title}</div>
                  <div className="text-slate-500">{t.description}</div>
                  <div className="text-[11px] text-slate-400 font-mono">
                    PIC: {t.assigneeName} · {formatPriorityLabel(t.priority)} · Tenggat {t.dueDate}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setActivePage(t.relatedModule)}
                  >
                    Buka Modul
                  </Button>
                  <select
                    value={t.status}
                    onChange={(e) => {
                      const nextStatus = e.target.value as TeamTask['status'];
                      if (nextStatus === t.status) return;
                      requestConfirm({
                        title: `Ubah Status Tugas "${t.title}"?`,
                        message: `Status tugas akan diperbarui ke ${
                          nextStatus === 'TODO'
                            ? 'Belum Dikerjakan'
                            : nextStatus === 'IN_PROGRESS'
                              ? 'Sedang Dikerjakan'
                              : 'Selesai'
                        }.`,
                        confirmLabel: 'Ya, Ubah Status',
                        onConfirm: () => updateTaskStatus(t.id, nextStatus),
                      });
                    }}
                    aria-label={`Ubah status tugas ${t.title}`}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  >
                    <option value="TODO">Belum Dikerjakan</option>
                    <option value="IN_PROGRESS">Sedang Dikerjakan</option>
                    <option value="DONE">Selesai</option>
                  </select>
                </div>
              </div>
            ))}
          </div>
        </Surface>

        <Surface className="p-4 space-y-3">
          <SectionHeader title="Log Aktivitas Terbaru" />
          <div className="space-y-2.5 text-xs">
            {events.slice(0, 7).map((ev) => (
              <div key={ev.id} className="pb-2 border-b border-slate-100 dark:border-slate-800">
                <div className="font-medium">{ev.title}</div>
                <div className="text-[11px] text-slate-400">{ev.description}</div>
                <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                  {formatDateID(ev.timestamp, true)}
                </div>
              </div>
            ))}
          </div>
        </Surface>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Buat Tugas Tim Baru"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAdd} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium mb-1">Judul Tugas</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Deskripsi</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Penanggung Jawab</label>
              <select
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                {teamMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Prioritas</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TeamTask['priority'])}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="LOW">Prioritas Rendah</option>
                <option value="MEDIUM">Prioritas Sedang</option>
                <option value="HIGH">Prioritas Tinggi</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Tenggat</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Modul Terkait</label>
              <select
                value={relatedModule}
                onChange={(e) => setRelatedModule(e.target.value as NavPage)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="orders">1. Pesanan Masuk</option>
                <option value="fulfillment">3. Pesan ke Supplier (PO)</option>
                <option value="products">Katalog Produk</option>
                <option value="finance">Keuangan &amp; Laporan</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan Tugas</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
