import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { NavPage, TeamTask } from '../types/domain';
import { formatDateID } from '../utils/formatters';
import {
  formatPriorityLabel,
  formatTeamMemberStatusLabel,
} from '../utils/processFlow';
import { Button, Modal, SectionHeader, Surface } from '../components/ui/Primitives';

export function TeamPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const teamMembers = useAppStore((s) => s.teamMembers);
  const tasks = useAppStore((s) => s.tasks);
  const events = useAppStore((s) => s.events);
  const addTask = useAppStore((s) => s.addTask);
  const updateTaskStatus = useAppStore((s) => s.updateTaskStatus);
  const setActivePage = useAppStore((s) => s.setActivePage);

  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assigneeId, setAssigneeId] = useState(teamMembers[0]?.id || 'tm-1');
  const [priority, setPriority] = useState<TeamTask['priority']>('MEDIUM');
  const [dueDate, setDueDate] = useState('2026-12-14');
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
    addTask({
      title: title.trim(),
      description: description.trim(),
      assigneeId: member.id,
      assigneeName: member.name,
      priority,
      status: 'TODO',
      dueDate,
      relatedModule,
    });
    setModalOpen(false);
    setTitle('');
    setDescription('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Manajemen Tim & Tugas Operasional
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Delegasikan tindak lanjut pesanan, supplier, keuangan, dan pemasaran ke anggota tim.
          </p>
        </div>
        <Button size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="w-3.5 h-3.5" />
          <span>Tambah Tugas</span>
        </Button>
      </div>

      {/* Team Members */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {bizMembers.map((m) => (
          <Surface key={m.id} className="p-4">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-sm">{m.name}</div>
              <span className="text-[11px] text-slate-400">
                {formatTeamMemberStatusLabel(m.status)}
              </span>
            </div>
            <div className="text-xs text-blue-600 dark:text-blue-400 mt-0.5">{m.role}</div>
            <div className="text-[11px] text-slate-400 mt-2">{m.email}</div>
            <div className="text-[11px] text-slate-400 font-mono">{m.phone}</div>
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
                    onChange={(e) => updateTaskStatus(t.id, e.target.value as TeamTask['status'])}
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
                <option value="finance">Keuangan & Laporan</option>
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
