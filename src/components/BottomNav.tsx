import { BarChart3, History, Settings, Video } from 'lucide-react';

export type TabKey = 'record' | 'logs' | 'analytics' | 'settings';

interface BottomNavProps {
  activeTab: TabKey;
  pendingCount?: number;
  busyLabel?: string | null;
  onChange: (tab: TabKey) => void;
}

const ITEMS: { key: TabKey; label: string; icon: typeof Video }[] = [
  { key: 'record', label: '記録', icon: Video },
  { key: 'logs', label: 'ログ', icon: History },
  { key: 'analytics', label: '比較・分析', icon: BarChart3 },
  { key: 'settings', label: '設定', icon: Settings },
];

export function BottomNav({
  activeTab,
  pendingCount = 0,
  busyLabel = null,
  onChange,
}: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="メインナビゲーション">
      <div className="bottom-nav-inner">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.key;
          const showBadge = item.key === 'record' && pendingCount > 0;
          return (
            <button
              key={item.key}
              id={`nav-${item.key}`}
              type="button"
              className={`nav-item ${isActive ? 'active' : ''}`}
              style={{ position: 'relative' }}
              onClick={() => {
                if (busyLabel && !isActive) {
                  const ok = window.confirm(
                    `現在「${busyLabel}」です。別のタブへ移動すると処理が中断されます。移動しますか？`
                  );
                  if (!ok) return;
                }
                onChange(item.key);
              }}
              aria-current={isActive ? 'page' : undefined}
            >
              <span style={{ position: 'relative', display: 'inline-flex' }}>
                <Icon size={21} strokeWidth={isActive ? 2.2 : 1.75} />
                {showBadge && (
                  <span
                    style={{
                      position: 'absolute',
                      top: -5,
                      right: -9,
                      minWidth: 16,
                      height: 16,
                      padding: '0 4px',
                      borderRadius: 999,
                      background: 'var(--accent-copper)',
                      color: '#14110e',
                      fontSize: '0.66rem',
                      fontWeight: 700,
                      display: 'grid',
                      placeItems: 'center',
                      lineHeight: 1,
                    }}
                  >
                    {pendingCount}
                  </span>
                )}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
