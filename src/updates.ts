import { useEffect, useRef, useState } from "react";

const build = document.querySelector<HTMLMetaElement>(
  'meta[name="freedb-build"]',
)?.content;
const service =
  import.meta.env.PROD && "serviceWorker" in navigator
    ? navigator.serviceWorker
    : null;

export function useUpdates() {
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");
  const [available, setAvailable] = useState("");
  const [dismissed, dismiss] = useState("");
  const running = useRef(false);
  const registration = useRef<ServiceWorkerRegistration>();

  async function syncWorker() {
    if (!service) return;
    if (!registration.current) {
      registration.current = await service.register("./sw.js", {
        updateViaCache: "none",
      });
    } else if (!registration.current.installing) {
      await registration.current.update();
    }
  }

  async function check(updateWorker = true) {
    if (!build) {
      setMessage("开发模式下不检查更新");
      return;
    }
    if (running.current) return;
    running.current = true;
    setChecking(true);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    try {
      if (!navigator.onLine) throw Error();
      // Registration can succeed even if a proxy drops the metadata request.
      if (updateWorker)
        void syncWorker().catch(() => {
          registration.current = undefined;
        });
      // The version marker lives in the HTML, so it changes even for rebuilds
      // that use the same package version. This request bypasses shell caching.
      const res = await fetch(`./index.html?check=${Date.now()}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok) throw Error();
      const latest = (await res.text()).match(
        /name="freedb-build" content="([a-f0-9]{16}:[\w.-]+)"/,
      )?.[1];
      if (!latest) throw Error();
      setAvailable(latest !== build ? latest : "");
      setMessage(latest === build ? "已是最新版本" : "");
    } catch {
      setMessage(
        navigator.onLine
          ? "暂时无法确认更新，请稍后重试"
          : "当前离线，联网后将自动检查",
      );
    } finally {
      clearTimeout(timeout);
      running.current = false;
      setChecking(false);
    }
  }
  useEffect(() => {
    if (!build) return;
    const visible = () => {
      if (document.visibilityState === "visible") void check();
    };
    const activated = () => {
      if (document.visibilityState === "visible") void check(false);
    };
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) visible();
    };
    void check();
    window.addEventListener("online", visible);
    window.addEventListener("pageshow", restored);
    document.addEventListener("visibilitychange", visible);
    service?.addEventListener("controllerchange", activated);
    return () => {
      window.removeEventListener("online", visible);
      window.removeEventListener("pageshow", restored);
      document.removeEventListener("visibilitychange", visible);
      service?.removeEventListener("controllerchange", activated);
    };
  }, []);
  return {
    check: () => check(),
    checking,
    message,
    version: available.split(":")[1],
    show: !!available && available !== dismissed,
    later: () => dismiss(available),
  };
}
