import { ChevronDown, Pencil, Zap } from 'lucide-react';
import * as React from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '~/lib/utils';
import { getLatencyColor } from '~/modules/proxies/utils';
import { DelayMapping } from '~/store/types';

export { getLatencyColor };

const { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } = React;

// 折叠态圆点的排布节奏：圆点 12px + 间距 5px
const DOT_PITCH = 17;

const iconActionBaseClass =
  'inline-flex items-center justify-center appearance-none size-[26px] p-0 border-0 rounded-[7px] bg-transparent text-muted-foreground cursor-pointer opacity-0 pointer-events-none transition-[opacity,background-color,color] duration-150 hover:bg-accent hover:text-primary focus-visible:opacity-100 focus-visible:pointer-events-auto focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-1 group-hover/card-header:opacity-100 group-hover/card-header:pointer-events-auto group-focus-within/card-header:opacity-100 group-focus-within/card-header:pointer-events-auto [@media(hover:none)]:opacity-100 [@media(hover:none)]:pointer-events-auto';
const iconActionBusyClass =
  'opacity-100 pointer-events-auto text-primary animate-[pulse_1s_ease-in-out_infinite]';

function countAvailableProxies(names: string[], delay: DelayMapping): number {
  return names.filter((name) => {
    const d = delay[name];
    return d && typeof d.number === 'number' && d.number > 0;
  }).length;
}

/** 代理组 / 提供商卡片的外壳 */
export function ProxyCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-3.5 py-3 bg-card border border-border rounded-[14px] shadow-card transition-[border-color,box-shadow] duration-200">
      {children}
    </div>
  );
}

/** 卡片头部：名称 + 类型徽章 + 右侧延迟 / 测速 / 折叠箭头。整行点击折叠。 */
export function ProxyCardHeader({
  name,
  logoUrl,
  onEditLogo,
  type,
  isOpen,
  toggle,
  badges,
  latency,
  latencyColor,
  onTest,
  isTesting,
  extraActions,
}: {
  name: string;
  logoUrl?: string;
  onEditLogo?: () => void;
  type: string;
  isOpen: boolean;
  toggle: () => void;
  badges?: React.ReactNode;
  latency?: number;
  latencyColor?: string;
  onTest?: () => void;
  isTesting?: boolean;
  extraActions?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const [failedLogo, setFailedLogo] = useState('');
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggle();
      }
    },
    [toggle],
  );

  return (
    <div
      className="group/card-header flex items-center gap-2 min-w-0 cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-4 focus-visible:rounded-md"
      onClick={toggle}
      onKeyDown={handleKeyDown}
      role="button"
      tabIndex={0}
      aria-expanded={isOpen}
    >
      {onEditLogo ? (
        <button
          type="button"
          className="inline-flex items-center justify-center size-7 shrink-0 rounded-md border-0 bg-transparent p-0 cursor-pointer hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
          title={t('edit_group_icon')}
          aria-label={t('edit_group_icon_for', { name })}
          onClick={(event) => {
            event.stopPropagation();
            onEditLogo();
          }}
          onKeyDown={(event) => event.stopPropagation()}
        >
          {logoUrl && failedLogo !== logoUrl ? (
            <img
              src={logoUrl}
              alt=""
              aria-hidden
              className="size-6 rounded-md object-contain"
              referrerPolicy="no-referrer"
              onError={() => setFailedLogo(logoUrl)}
            />
          ) : (
            <Pencil size={15} className="text-muted-foreground" aria-hidden />
          )}
        </button>
      ) : null}
      <span
        className="text-[0.98rem] font-semibold text-foreground-strong whitespace-nowrap overflow-hidden text-ellipsis min-w-0"
        title={name}
      >
        {name}
      </span>
      {type ? (
        <span className="shrink-0 text-[0.68rem] font-medium leading-none px-[7px] py-1 rounded-md bg-badge text-badge-foreground">
          {type}
        </span>
      ) : null}
      {badges}
      <span className="flex-1 min-w-2" />
      <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
        {extraActions}
        {onTest ? (
          <button
            type="button"
            className={cn(iconActionBaseClass, isTesting && iconActionBusyClass)}
            onClick={onTest}
            title={t('Test Latency')}
            aria-label={t('Test Latency')}
            disabled={isTesting}
          >
            <Zap size={15} />
          </button>
        ) : null}
      </div>
      {typeof latency === 'number' && latency > 0 ? (
        <span
          className="shrink-0 font-mono text-[0.8rem] font-medium"
          style={{ color: latencyColor }}
        >
          {latency} ms
        </span>
      ) : null}
      <span
        className={cn(
          'inline-flex shrink-0 text-muted-foreground transition-transform duration-300 ease-in-out',
          isOpen ? 'rotate-180' : 'rotate-0',
        )}
        aria-hidden
      >
        <ChevronDown size={18} />
      </span>
    </div>
  );
}

/** 头部下方的可点击图标按钮（提供商卡片的「更新」等） */
export function ProxyCardAction({
  onClick,
  title,
  children,
  isBusy,
}: {
  onClick: () => void;
  title: string;
  children: React.ReactNode;
  isBusy?: boolean;
}) {
  return (
    <button
      type="button"
      className={cn(iconActionBaseClass, isBusy && iconActionBusyClass)}
      onClick={onClick}
      title={title}
      aria-label={title}
    >
      {children}
    </button>
  );
}

const AvailabilityBar = memo(function AvailabilityBar({
  all,
  delay,
}: {
  all: string[];
  delay: DelayMapping;
}) {
  const total = all.length;
  const available = useMemo(() => countAvailableProxies(all, delay), [all, delay]);
  const pct = total > 0 ? Math.round((available / total) * 100) : 0;

  return (
    <div className="w-full max-w-[220px] flex items-center" title={`${available}/${total}`}>
      <div className="flex-1 h-[5px] rounded-[3px] bg-secondary overflow-hidden">
        <div
          className="h-full rounded-[3px] bg-[#67c23a] transition-[width] duration-400 ease-in-out"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
});

/**
 * 状态行：左侧当前节点，右侧节点圆点（没有当前节点时圆点靠左）。圆点插槽的宽度由 flex 决定而不是内容，
 * 所以可以直接测量它来判断一行放不放得下——放不下就退化成可用率进度条。
 */
export type NowChainItem = { name: string; icon?: string };

function NowChainIcon({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  React.useEffect(() => setFailed(false), [url]);
  return failed ? null : (
    <img
      className="size-4 shrink-0 rounded object-contain"
      src={url}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

export function ProxyCardStatusRow({
  nowChain,
  nowColor,
  itemCount,
  allItems,
  delay,
  renderDots,
}: {
  nowChain?: NowChainItem[];
  nowColor?: string;
  /** 参与圆点渲染的节点数（过滤后） */
  itemCount: number;
  /** 计算可用率用的完整节点列表 */
  allItems: string[];
  delay: DelayMapping;
  renderDots: () => React.ReactNode;
}) {
  const dotsSlotRef = useRef<HTMLDivElement>(null);
  // null = not measured yet; a measured 0 must not fall back to "fits everything"
  const [slotWidth, setSlotWidth] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = dotsSlotRef.current;
    if (!el) return;
    // sync read before first paint to avoid flash — content box, to match
    // the ResizeObserver's contentRect below (the slot has horizontal padding)
    const cs = getComputedStyle(el);
    setSlotWidth(el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
    const ro = new ResizeObserver((entries) => {
      setSlotWidth(entries[0].contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const dotsPerRow = slotWidth === null ? Infinity : Math.floor(slotWidth / DOT_PITCH);
  const showBar = itemCount > dotsPerRow;

  return (
    <div className="flex items-center gap-3 mt-2 min-h-[22px]">
      {nowChain?.length ? (
        <span
          className="inline-flex items-center gap-1.5 flex-[0_1_auto] min-w-0 text-[0.8rem] text-muted-foreground whitespace-nowrap overflow-hidden text-ellipsis"
          title={nowChain.map((item) => item.name).join(' › ')}
        >
          <i
            className="shrink-0 size-[9px] rounded-full"
            style={{ background: nowColor }}
            aria-hidden
          />
          {nowChain.map((item, index) => (
            <React.Fragment key={index}>
              {index > 0 && <span>›</span>}
              <span className="inline-flex items-center gap-1 min-w-0">
                {item.icon && <NowChainIcon url={item.icon} />}
                <span className="truncate">{item.name}</span>
              </span>
            </React.Fragment>
          ))}
        </span>
      ) : null}
      {/* flex-basis must be 0 so slot width depends on flex layout rather than content, preventing feedback loops (#123). */}
      <div
        className={cn(
          'flex-[1_1_0] min-w-12 self-stretch overflow-hidden flex items-center',
          nowChain?.length ? 'justify-end pr-[3px] -mr-[3px]' : 'justify-start pl-[3px] -ml-[3px]',
        )}
        ref={dotsSlotRef}
      >
        {showBar ? <AvailabilityBar all={allItems} delay={delay} /> : renderDots()}
      </div>
    </div>
  );
}
