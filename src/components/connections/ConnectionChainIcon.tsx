import * as React from 'react';

type Props = {
  name: string;
  icons: Record<string, string>;
};

export function ConnectionChainIcon({ name, icons }: Props) {
  const url = icons[name];
  const [failedUrl, setFailedUrl] = React.useState('');
  if (!url || failedUrl === url) return null;

  return (
    <img
      className="inline-block size-4 shrink-0 rounded object-contain"
      src={url}
      alt=""
      aria-hidden
      referrerPolicy="no-referrer"
      onError={() => setFailedUrl(url)}
    />
  );
}
