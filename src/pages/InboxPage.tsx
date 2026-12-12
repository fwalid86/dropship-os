import { useMemo, useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { formatDateID } from '../utils/formatters';
import { Button, Surface } from '../components/ui/Primitives';

const REPLY_TEMPLATES = [
  'Halo Kak, pesanan saat ini sedang diproses oleh gudang supplier. Resi otomatis akan kami kabari setelah diserahkan ke kurir.',
  'Terima kasih telah menghubungi Nusantara Living! Produk tersebut ready stok di gudang utama dan siap dikirim hari ini sebelum jam 15.00 WIB.',
  'Mohon maaf atas keterlambatannya Kak, kami sedang eskalasi nomor resi ini ke pihak ekspedisi terkait.',
];

export function InboxPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const conversations = useAppStore((s) => s.conversations);
  const customers = useAppStore((s) => s.customers);
  const teamMembers = useAppStore((s) => s.teamMembers);
  const replyConversation = useAppStore((s) => s.replyConversation);
  const updateConversationMeta = useAppStore((s) => s.updateConversationMeta);

  const bizConvs = useMemo(
    () => conversations.filter((c) => c.businessId === activeBusinessId),
    [conversations, activeBusinessId]
  );

  const [selectedId, setSelectedId] = useState<string>(bizConvs[0]?.id || '');
  const [channelFilter, setChannelFilter] = useState('ALL');
  const [replyText, setReplyText] = useState('');

  const filteredConvs = useMemo(
    () =>
      bizConvs.filter((c) => channelFilter === 'ALL' || c.channel === channelFilter),
    [bizConvs, channelFilter]
  );

  const activeConv =
    filteredConvs.find((c) => c.id === selectedId) || filteredConvs[0] || null;
  const activeCustomer = customers.find((c) => c.id === activeConv?.customerId) || null;

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || !replyText.trim()) return;
    replyConversation(activeConv.id, replyText.trim());
    setReplyText('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Pusat Komunikasi Pelanggan
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Arsitektur konektor siap-provider (WhatsApp, Instagram, Messenger, Email, Website Chat) — saat ini menggunakan kotak masuk demo lokal.
          </p>
        </div>
        <select
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value)}
          aria-label="Filter kanal komunikasi"
          className="px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
        >
          <option value="ALL">Semua Kanal</option>
          <option value="WhatsApp">WhatsApp</option>
          <option value="Instagram">Instagram</option>
          <option value="Facebook Messenger">Facebook Messenger</option>
          <option value="Email">Email</option>
          <option value="Website Chat">Website Chat</option>
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[540px]">
        {/* Left Conversation List */}
        <Surface className="lg:col-span-3 overflow-hidden flex flex-col">
          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
            Daftar Percakapan ({filteredConvs.length})
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto flex-1">
            {filteredConvs.map((conv) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => setSelectedId(conv.id)}
                className={`w-full text-left p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer ${
                  activeConv?.id === conv.id ? 'bg-blue-600/10' : ''
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold truncate">{conv.customerName}</span>
                  <span className="text-[10px] font-mono text-slate-400">{conv.priority}</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {conv.channel} · {conv.label}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 truncate mt-1">
                  {conv.messages[conv.messages.length - 1]?.text}
                </div>
              </button>
            ))}
          </div>
        </Surface>

        {/* Center Chat Area */}
        <Surface className="lg:col-span-6 flex flex-col overflow-hidden">
          {activeConv ? (
            <>
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-sm">{activeConv.customerName}</div>
                  <div className="text-slate-400">
                    {activeConv.channel} · {activeConv.label} · Status: {activeConv.followUpStatus}
                  </div>
                </div>
                <span className="text-[11px] text-amber-600 dark:text-amber-400">
                  Mode Demo Lokal (API Belum Terhubung)
                </span>
              </div>

              <div className="flex-1 p-4 space-y-3 overflow-y-auto">
                {activeConv.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${
                      m.sender === 'AGENT' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[80%] px-3.5 py-2.5 rounded-xl text-xs leading-relaxed ${
                        m.sender === 'AGENT'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {m.text}
                    </div>
                    <span className="text-[10px] text-slate-400 font-mono mt-1">
                      {m.senderName} · {formatDateID(m.timestamp, true)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Templates + Reply Input */}
              <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {REPLY_TEMPLATES.map((tpl, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setReplyText(tpl)}
                      className="px-2.5 py-1 text-[11px] rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Templat Balasan #{idx + 1}
                    </button>
                  ))}
                </div>
                <form onSubmit={handleSend} className="flex gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Tulis balasan untuk dicatat di log komunikasi..."
                    className="flex-1 px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  />
                  <Button type="submit" size="sm">
                    <Send className="w-3.5 h-3.5" />
                    <span>Kirim Draf</span>
                  </Button>
                </form>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-xs text-slate-400 p-8">
              <MessageSquare className="w-6 h-6 mb-2" />
              <span>Pilih percakapan untuk melihat riwayat pesan.</span>
            </div>
          )}
        </Surface>

        {/* Right Customer & Assignment Panel */}
        <Surface className="lg:col-span-3 p-4 space-y-4 text-xs">
          <div className="font-semibold text-sm">Panel Konteks & Penugasan</div>
          {activeConv && (
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Prioritas</label>
                <select
                  value={activeConv.priority}
                  onChange={(e) =>
                    updateConversationMeta(activeConv.id, {
                      priority: e.target.value as 'LOW' | 'MEDIUM' | 'HIGH',
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  <option value="LOW">LOW</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="HIGH">HIGH</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Penanggung Jawab</label>
                <select
                  value={activeConv.assignedTo}
                  onChange={(e) =>
                    updateConversationMeta(activeConv.id, { assignedTo: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  {teamMembers.map((tm) => (
                    <option key={tm.id} value={tm.name}>
                      {tm.name} ({tm.role})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Status Follow-Up</label>
                <select
                  value={activeConv.followUpStatus}
                  onChange={(e) =>
                    updateConversationMeta(activeConv.id, {
                      followUpStatus: e.target.value as 'OPEN' | 'WAITING_CUSTOMER' | 'RESOLVED',
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  <option value="OPEN">OPEN</option>
                  <option value="WAITING_CUSTOMER">WAITING_CUSTOMER</option>
                  <option value="RESOLVED">RESOLVED</option>
                </select>
              </div>

              {activeCustomer && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="font-semibold">Profil Pelanggan</div>
                  <div>{activeCustomer.name}</div>
                  <div className="text-slate-400">{activeCustomer.city}</div>
                  <div className="font-mono text-slate-400">{activeCustomer.phone}</div>
                  <div className="text-slate-400">Segmen: {activeCustomer.segment}</div>
                </div>
              )}
            </div>
          )}
        </Surface>
      </div>
    </div>
  );
}
