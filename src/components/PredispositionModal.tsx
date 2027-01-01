import { useEffect } from 'react';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { ContextState } from '../types/pharma';

export interface PredispositionSettingDef {
  key: keyof ContextState;
  title: string;
  titleZh: string;
  descriptionZh: string;
  offValue: 'normal' | 'absent';
  offLabel: string;
  offLabelZh: string;
  onValue: 'depleted' | 'present' | 'reduced' | 'attenuated';
  onLabel: string;
  onLabelZh: string;
}

export const PREDISPOSITION_SETTINGS: PredispositionSettingDef[] = [
  {
    key: 'volume',
    title: 'Volume depletion',
    titleZh: '容量不足狀態',
    descriptionZh: '影響有效循環血容量起點與腎灌注儲備，並調控腎臟低灌注／AKI 風險觸發敏感度。',
    offValue: 'normal',
    offLabel: 'normal',
    offLabelZh: '容量正常',
    onValue: 'depleted',
    onLabel: 'depleted',
    onLabelZh: '容量不足',
  },
  {
    key: 'asthma',
    title: 'Asthma',
    titleZh: '哮喘情境',
    descriptionZh: '影響氣道平滑肌 β2 受體維持張力，決定非選擇性 β 阻斷之支氣管痙攣風險起點。',
    offValue: 'absent',
    offLabel: 'absent',
    offLabelZh: '無哮喘',
    onValue: 'present',
    onLabel: 'present',
    onLabelZh: '有哮喘',
  },
  {
    key: 'nsaidSensitivity',
    title: 'NSAID airway sensitivity',
    titleZh: 'NSAID 氣道敏感',
    descriptionZh: '非所有哮喘皆對 NSAID 敏感；僅在 present 時表達花生四烯酸分流至白三烯之氣道風險。',
    offValue: 'absent',
    offLabel: 'absent',
    offLabelZh: '無敏感史',
    onValue: 'present',
    onLabel: 'present',
    onLabelZh: '已知敏感',
  },
  {
    key: 'renalBaseline',
    title: 'Reduced renal baseline',
    titleZh: '基礎腎功能偏低',
    descriptionZh: '分類情境；基礎腎功能儲備偏低時對腎小球濾過壓變化與出入球小動脈調節較敏感。',
    offValue: 'normal',
    offLabel: 'normal',
    offLabelZh: '一般基線',
    onValue: 'reduced',
    onLabel: 'reduced',
    onLabelZh: '儲備偏低',
  },
  {
    key: 'diabetes',
    title: 'Diabetes context',
    titleZh: '血糖／糖尿病情境',
    descriptionZh: '影響低血糖警示及 β 阻斷遮蔽心悸等交感神經症狀相關路徑之可見情境。',
    offValue: 'absent',
    offLabel: 'absent',
    offLabelZh: '無糖尿病',
    onValue: 'present',
    onLabel: 'present',
    onLabelZh: '糖尿病情境',
  },
  {
    key: 'baroreflex',
    title: 'Attenuated baroreflex',
    titleZh: '壓力反射減弱',
    descriptionZh: '一般反射（normal）啟用動脈壓力反射負回饋（BP → SNS）；減弱時不假設產生完整代償。',
    offValue: 'normal',
    offLabel: 'normal',
    offLabelZh: '一般反射',
    onValue: 'attenuated',
    onLabel: 'attenuated',
    onLabelZh: '反射減弱',
  },
];

interface PredispositionModalProps {
  open: boolean;
  context: ContextState;
  onChangeContext: (key: keyof ContextState, value: string) => void;
  onResetAll: () => void;
  onClose: () => void;
}

export function PredispositionModal({
  open,
  context,
  onChangeContext,
  onResetAll,
  onClose,
}: PredispositionModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const configuredCount = PREDISPOSITION_SETTINGS.filter(
    (s) => context[s.key] !== 'unknown',
  ).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Predisposition and scenario settings"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-[24px] border border-[#EBE3D8] bg-[#FFFDF9] shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[#EBE3D8] px-5 py-4 bg-[#FAF6F0]">
          <div>
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[#B65E2E]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#2B2118]">
                Predisposition & Scenarios · 易感性與情境設定
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#6B5B4D] leading-relaxed">
              設定患者情境起點。<strong>Not set（未指定）</strong>與 Off 保持嚴格區分，未指定時絕不自動假設為正常或無病史。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close predisposition panel"
            className="rounded-full p-1.5 text-[#6B5B4D] hover:bg-[#F0EAE1] hover:text-[#2B2118] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Toolbar: Reset all */}
        <div className="flex items-center justify-between border-b border-[#EBE3D8] px-5 py-2.5 bg-[#FFFDF9] text-xs">
          <div className="text-[#6B5B4D]">
            目前設定：
            <span className="ml-1 font-semibold text-[#2B2118]">
              {configuredCount > 0 ? `${configuredCount} 項已指定` : '全部為 Not set (未指定)'}
            </span>
          </div>
          {configuredCount > 0 && (
            <button
              type="button"
              onClick={onResetAll}
              className="inline-flex items-center gap-1 font-medium text-[#8A5311] hover:text-[#6B3F09] hover:underline"
            >
              <RotateCcw className="h-3 w-3" />
              <span>全部重設為 Not set</span>
            </button>
          )}
        </div>

        {/* Settings List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 pv-scroll">
          {PREDISPOSITION_SETTINGS.map((item) => {
            const currentValue = context[item.key];
            const isUnknown = currentValue === 'unknown';
            const isOff = currentValue === item.offValue;
            const isOn = currentValue === item.onValue;

            const handleToggleSwitch = () => {
              if (isUnknown) {
                // If neutral Not set, clicking switch toggles to On state
                onChangeContext(item.key, item.onValue);
              } else if (isOn) {
                // If On, toggle to Off
                onChangeContext(item.key, item.offValue);
              } else {
                // If Off, toggle to On
                onChangeContext(item.key, item.onValue);
              }
            };

            return (
              <div
                key={item.key}
                className="rounded-[16px] border border-[#EBE3D8] bg-[#FFFDF9] p-3.5 transition-colors hover:border-[#D88C61]/60"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  {/* Left: Titles & description */}
                  <div className="min-w-0 pr-2">
                    <div className="flex items-baseline gap-2">
                      <span className="text-sm font-semibold text-[#2B2118]">
                        {item.title}
                      </span>
                      <span className="text-xs text-[#6B5B4D]">
                        {item.titleZh}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#6B5B4D] leading-relaxed">
                      {item.descriptionZh}
                    </p>
                  </div>

                  {/* Right: Switch & Segmented Controls */}
                  <div className="flex shrink-0 items-center gap-3 self-end sm:self-center">
                    {/* Visual Tri-State Switch */}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isUnknown ? 'mixed' : isOn}
                      aria-label={`Toggle ${item.title}`}
                      onClick={handleToggleSwitch}
                      title={
                        isUnknown
                          ? 'Current: Not set (click to turn On)'
                          : isOn
                            ? `Current: On (${item.onLabel}) (click to turn Off)`
                            : `Current: Off (${item.offLabel}) (click to turn On)`
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D88C61] ${
                        isUnknown
                          ? 'border-dashed border-[#C5B8A8] bg-[#F4EFE8]'
                          : isOn
                            ? 'border-[#B65E2E] bg-[#B65E2E]'
                            : 'border-[#D9CFC2] bg-[#E8E1D5]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full shadow-xs transition duration-200 ease-in-out mt-0.5 ${
                          isUnknown
                            ? 'translate-x-[11px] bg-[#A89A88]'
                            : isOn
                              ? 'translate-x-[22px] bg-[#FFFDF9]'
                              : 'translate-x-[2px] bg-[#FFFDF9]'
                        }`}
                      />
                    </button>

                    {/* Segmented selection buttons: Off | Not set | On */}
                    <div className="inline-flex rounded-lg border border-[#EBE3D8] bg-[#F9F5F0] p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => onChangeContext(item.key, item.offValue)}
                        className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                          isOff
                            ? 'bg-[#FFFDF9] text-[#2B2118] shadow-xs'
                            : 'text-[#6B5B4D] hover:text-[#2B2118]'
                        }`}
                        title={`Set to Off (${item.offLabel}: ${item.offLabelZh})`}
                      >
                        Off ({item.offLabel})
                      </button>

                      <button
                        type="button"
                        onClick={() => onChangeContext(item.key, 'unknown')}
                        className={`rounded-md px-2 py-1 font-medium transition-colors ${
                          isUnknown
                            ? 'bg-[#FFFDF9] text-[#8A5311] shadow-xs ring-1 ring-[#D88C61]/50'
                            : 'text-[#6B5B4D] hover:text-[#2B2118]'
                        }`}
                        title="Reset to Not set (unknown / 未指定)"
                      >
                        Not set
                      </button>

                      <button
                        type="button"
                        onClick={() => onChangeContext(item.key, item.onValue)}
                        className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                          isOn
                            ? 'bg-[#B65E2E] text-[#FFFDF9] shadow-xs'
                            : 'text-[#6B5B4D] hover:text-[#2B2118]'
                        }`}
                        title={`Set to On (${item.onLabel}: ${item.onLabelZh})`}
                      >
                        On ({item.onLabel})
                      </button>
                    </div>
                  </div>
                </div>

                {/* State summary footer */}
                <div className="mt-2 flex items-center justify-between border-t border-[#EBE3D8]/60 pt-1.5 text-[10.5px]">
                  <span className="text-[#8C7B6D]">
                    當前數值：
                    <span className="ml-1 font-mono-tabular font-medium text-[#2B2118]">
                      {isUnknown
                        ? 'unknown (Not set · 未指定)'
                        : isOff
                          ? `${item.offValue} (Off · ${item.offLabelZh})`
                          : `${item.onValue} (On · ${item.onLabelZh})`}
                    </span>
                  </span>
                  {!isUnknown && (
                    <button
                      type="button"
                      onClick={() => onChangeContext(item.key, 'unknown')}
                      className="text-[#8A5311] hover:underline"
                    >
                      重設為 Not set
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#EBE3D8] px-5 py-3 bg-[#FAF6F0] text-xs">
          <span className="text-[#6B5B4D]">
            變更情境會即時觸發因果圖重推導，並保留在目前 Case Tab。
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[#2B2118] px-4 py-1.5 font-medium text-[#FFFDF9] hover:bg-[#433529] transition-colors"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
