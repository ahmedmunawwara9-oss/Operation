import { useCallback, useEffect, useState } from 'react';

const CHECK_INTERVAL_MS = 30_000;
const REQUEST_TIMEOUT_MS = 5_000;

export function useConnectivityCheck(): {
  isConnected: boolean;
  recheckNow: () => Promise<boolean>;
} {
  const [isConnected, setIsConnected] = useState<boolean>(true);

  const checkConnectivity = useCallback(async (): Promise<boolean> => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const targetUrl = `${import.meta.env.BASE_URL}favicon.ico`;
      const response = await fetch(targetUrl, {
        method: 'HEAD',
        cache: 'no-store',
        signal: controller.signal,
      });
      const ok = response.ok;
      setIsConnected(ok);
      return ok;
    } catch {
      setIsConnected(false);
      return false;
    } finally {
      window.clearTimeout(timeoutId);
    }
  }, []);

  useEffect(() => {
    void checkConnectivity();

    const intervalId = window.setInterval(() => {
      void checkConnectivity();
    }, CHECK_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [checkConnectivity]);

  return { isConnected, recheckNow: checkConnectivity };
}
