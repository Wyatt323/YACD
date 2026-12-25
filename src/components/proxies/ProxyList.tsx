import * as React from 'react';
import { useTranslation } from 'react-i18next';

import { getProxyLatency } from '~/modules/proxies/utils';
import { DelayMapping, ProxiesMapping } from '~/store/types';

import { Proxy, ProxySmall } from './Proxy';

type ProxyListProps = {
  all: string[];
  proxies: ProxiesMapping;
  delay: DelayMapping;
  httpsLatencyTest: boolean;
  onTestLatency: (name: string, providerName?: string) => void;
  now?: string;
  isSelectable?: boolean;
  itemOnTapCallback?: (x: string) => void;
  show?: boolean;
};

function AdaptiveDetail({
  names,
  proxies,
  children,
}: {
  names: string[];
  proxies: ProxiesMapping;
  children: React.ReactNode;
}) {
  const [cardWidth, setCardWidth] = React.useState(180);

  React.useLayoutEffect(() => {
    let active = true;
    const measure = () => {
      const context = document.createElement('canvas').getContext('2d');
      if (!context) return;
      const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      context.font = `500 ${0.82 * rootSize}px ${getComputedStyle(document.body).fontFamily}`;
      const nameWidths = names.map((name) => context.measureText(name).width);
      const monoFont = getComputedStyle(document.documentElement).getPropertyValue('--font-mono');
      context.font = `500 ${0.6 * rootSize}px ${monoFont || 'monospace'}`;
      const cardWidths = names.map((name, index) => {
        const proxy = proxies[name];
        const badge = proxy?.udp ? (proxy.xudp ? 'XUDP' : 'UDP') : '';
        const badgeWidth = badge ? context.measureText(badge).width + 10 + 8 : 0;
        return nameWidths[index] + badgeWidth + 28;
      });
      if (active) {
        setCardWidth(Math.ceil(cardWidths.reduce((width, card) => Math.max(width, card), 180)));
      }
    };

    measure();
    void document.fonts?.ready.then(measure);
    return () => {
      active = false;
    };
  }, [names, proxies]);

  return (
    <div
      className="grid gap-2 mt-3"
      style={{
        gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%, ' + cardWidth + 'px),1fr))',
      }}
    >
      {children}
    </div>
  );
}

export function ProxyList({
  all,
  proxies,
  delay,
  httpsLatencyTest,
  onTestLatency,
  now,
  isSelectable,
  itemOnTapCallback,
}: ProxyListProps) {
  const proxyNames = all;

  return (
    <AdaptiveDetail names={proxyNames} proxies={proxies}>
      {proxyNames.map((proxyName) => {
        const proxy = proxies[proxyName] || {
          name: proxyName,
          type: 'Http' as const,
          udp: false,
          tfo: false,
          history: [],
        };
        return (
          <Proxy
            proxy={proxy}
            onTestLatency={onTestLatency}
            latency={getProxyLatency(proxies, delay, proxyName)}
            httpsLatencyTest={httpsLatencyTest}
            key={proxyName}
            onClick={itemOnTapCallback}
            isSelectable={isSelectable}
            name={proxyName}
            now={proxyName === now}
          />
        );
      })}
    </AdaptiveDetail>
  );
}

export function ProxyListSummaryView({
  all,
  proxies,
  delay,
  httpsLatencyTest,
  now,
  isSelectable,
  itemOnTapCallback,
}: ProxyListProps) {
  return (
    <div className="flex flex-nowrap gap-[5px] items-center">
      {all.map((proxyName) => {
        const proxy = proxies[proxyName] || {
          name: proxyName,
          type: 'Http' as const,
          udp: false,
          tfo: false,
          history: [],
        };
        return (
          <ProxySmall
            proxy={proxy}
            latency={getProxyLatency(proxies, delay, proxyName)}
            httpsLatencyTest={httpsLatencyTest}
            key={proxyName}
            onClick={itemOnTapCallback}
            isSelectable={isSelectable}
            name={proxyName}
            now={proxyName === now}
          />
        );
      })}
    </div>
  );
}

export function ProxyListGroupedByProvider({
  all,
  proxies,
  delay,
  httpsLatencyTest,
  onTestLatency,
  now,
  isSelectable,
  itemOnTapCallback,
}: ProxyListProps) {
  const { t } = useTranslation();
  // Group proxy names by their providerName
  const groups: { label: string; names: string[] }[] = React.useMemo(() => {
    const map = new Map<string, string[]>();
    for (const proxyName of all) {
      const providerName = proxies[proxyName]?.providerName ?? '';
      if (!map.has(providerName)) map.set(providerName, []);
      map.get(providerName)!.push(proxyName);
    }
    return Array.from(map.entries()).map(([label, names]) => ({ label, names }));
  }, [all, proxies]);

  return (
    <div>
      {groups.map(({ label, names }) => (
        <div key={label} className="mt-3">
          {label ? (
            <div className="flex items-center justify-between gap-2 text-[0.72rem] font-semibold text-muted-foreground">
              <span>{label}</span>
              <span className="font-mono font-normal">{t('node_qty', { n: names.length })}</span>
            </div>
          ) : null}
          <AdaptiveDetail names={names} proxies={proxies}>
            {names.map((proxyName) => {
              const proxy = proxies[proxyName] || {
                name: proxyName,
                type: 'Http' as const,
                udp: false,
                tfo: false,
                history: [],
              };
              return (
                <Proxy
                  proxy={proxy}
                  onTestLatency={onTestLatency}
                  latency={getProxyLatency(proxies, delay, proxyName)}
                  httpsLatencyTest={httpsLatencyTest}
                  key={proxyName}
                  onClick={itemOnTapCallback}
                  isSelectable={isSelectable}
                  name={proxyName}
                  now={proxyName === now}
                />
              );
            })}
          </AdaptiveDetail>
        </div>
      ))}
    </div>
  );
}
