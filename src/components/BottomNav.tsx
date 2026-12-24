import { BarChart3, History, Settings, Video } from 'lucide-react';

export type TabKey = 'record' | 'logs' | 'analytics' | 'settings';

interface BottomNavProps {
  activeTab: TabKey;
  onChange: (tab: TabKey) => void;
}

const ITEMS: { key: TabKey; label: string; icon: typeof Video }[] = [
  { key: 'record', label: '記録', icon: Video },
  { key: 'logs', label: 'ログ', icon: History },
  { key: 'analytics', label: '比較・分析', icon: BarChart3 },
  { key: 'settings', label: '設定', icon: Settings },
];

export function BottomNav({ activeTab, onChange }: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="メインナビゲーション">
      <div className="bottom-nav-inner">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.key;
          return (
            <button
              key={item.key}
              id={`nav-${item.key}`}
              type="button"
              className={`nav-item ${isActive ? 'active' : ''}`}
              onClick={() => onChange(item.key)}
              aria-current={isActive ? 'page' : undefined}
            >
              <Icon size={21} strokeWidth={isActive ? 2.2 : 1.75} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
