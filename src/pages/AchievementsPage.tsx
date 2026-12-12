import { Award, CheckCircle2, Flame, ShieldCheck } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { calculateLevelFromXp } from '../utils/businessLogic';
import { formatDateID } from '../utils/formatters';
import { SectionHeader, Surface } from '../components/ui/Primitives';

export function AchievementsPage() {
  const player = useAppStore((s) => s.player);
  const levelInfo = calculateLevelFromXp(player.xp);

  const dailyQuests = player.quests.filter((q) => q.period === 'DAILY');
  const weeklyQuests = player.quests.filter((q) => q.period === 'WEEKLY');

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          Pencapaian, Level & Buku Besar XP
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          XP hanya diberikan dari peristiwa bisnis tervalidasi tanpa duplikasi dan terpisah sepenuhnya dari saldo keuangan IDR.
        </p>
      </div>

      {/* Player Profile Banner */}
      <Surface className="p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-blue-600 dark:text-blue-400 font-semibold">
              Profil Operator · {levelInfo.rankTitle}
            </div>
            <h2 className="text-lg font-bold">{player.ownerName}</h2>
            <div className="text-xs text-slate-500">
              Level {levelInfo.level} · Reputasi Bisnis {player.reputationScore}/100 · Streak{' '}
              {player.streakDays} hari aktif
            </div>
          </div>

          <div className="w-full md:w-80 space-y-1.5">
            <div className="flex justify-between text-xs font-mono">
              <span>{player.xp} XP</span>
              <span className="text-slate-400">Target Lv.{levelInfo.level + 1}: {levelInfo.nextLevelXp} XP</span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-blue-600 dark:bg-blue-500"
                style={{ width: `${levelInfo.progressPercent}%` }}
              />
            </div>
          </div>
        </div>
      </Surface>

      {/* Quests */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Surface className="p-4 space-y-3">
          <SectionHeader
            title="Misi Harian (Daily Quests)"
            subtitle="Selesaikan melalui operasional di Dashboard"
          />
          <div className="space-y-2.5 text-xs">
            {dailyQuests.map((q) => (
              <div
                key={q.id}
                className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="font-semibold flex items-center gap-1.5">
                    {q.completed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Flame className="w-3.5 h-3.5 text-amber-500" />
                    )}
                    <span>{q.title}</span>
                  </div>
                  <div className="text-slate-400 mt-0.5">{q.description}</div>
                </div>
                <div className="text-right font-mono shrink-0">
                  <div className="font-semibold text-blue-600 dark:text-blue-400">
                    +{q.xpReward} XP
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {q.currentCount}/{q.targetCount}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Surface>

        <Surface className="p-4 space-y-3">
          <SectionHeader
            title="Tantangan Mingguan (Weekly Challenges)"
            subtitle="Target pertumbuhan operasional mingguan"
          />
          <div className="space-y-2.5 text-xs">
            {weeklyQuests.map((q) => (
              <div
                key={q.id}
                className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="font-semibold flex items-center gap-1.5">
                    {q.completed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5 text-blue-500" />
                    )}
                    <span>{q.title}</span>
                  </div>
                  <div className="text-slate-400 mt-0.5">{q.description}</div>
                </div>
                <div className="text-right font-mono shrink-0">
                  <div className="font-semibold text-blue-600 dark:text-blue-400">
                    +{q.xpReward} XP
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {q.currentCount}/{q.targetCount}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Surface>
      </div>

      {/* Achievements */}
      <Surface className="p-4 space-y-3">
        <SectionHeader title="Lencana Pencapaian Bisnis" />
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {player.achievements.map((ach) => (
            <div
              key={ach.id}
              className={`p-3.5 rounded-lg border text-xs ${
                ach.unlocked
                  ? 'bg-blue-600/5 border-blue-500/30'
                  : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 opacity-75'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-bold">
                  <Award
                    className={`w-4 h-4 ${
                      ach.unlocked ? 'text-amber-500' : 'text-slate-400'
                    }`}
                  />
                  <span>{ach.title}</span>
                </span>
                <span className="font-mono text-blue-600 dark:text-blue-400">
                  +{ach.xpReward} XP
                </span>
              </div>
              <p className="text-slate-500 dark:text-slate-400 mt-1.5">{ach.description}</p>
              <div className="mt-2 font-mono text-[11px] text-slate-400">
                {ach.unlocked
                  ? `Terbuka · ${formatDateID(ach.unlockedAt || '')}`
                  : `Progres: ${ach.currentValue.toLocaleString('id-ID')} / ${ach.targetValue.toLocaleString('id-ID')}`}
              </div>
            </div>
          ))}
        </div>
      </Surface>

      {/* XP Ledger */}
      <Surface className="p-4 space-y-3">
        <SectionHeader
          title="Buku Besar Transaksi XP (Anti-Duplikasi)"
          subtitle="Setiap peristiwa bisnis unik hanya tercatat satu kali"
        />
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {player.xpLedger.slice(0, 15).map((entry) => (
            <div key={entry.id} className="py-2 flex items-center justify-between">
              <div>
                <div className="font-medium">{entry.description}</div>
                <div className="text-[11px] font-mono text-slate-400">
                  {entry.eventKey} · {formatDateID(entry.timestamp, true)}
                </div>
              </div>
              <div className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                +{entry.amount} XP
              </div>
            </div>
          ))}
        </div>
      </Surface>
    </div>
  );
}
