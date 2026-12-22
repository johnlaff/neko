import { useCallback, useEffect, useState } from "react";
import { api } from "../api.ts";

export type PushState = "loading" | "unsupported" | "denied" | "off" | "on" | "busy";

export const registration = () =>
  "serviceWorker" in navigator && "PushManager" in window
    ? navigator.serviceWorker.ready
    : Promise.resolve(null);

/**
 * Re-sends this device's subscription once per visit. It ties the reminders to the signed-in
 * device (older subscriptions were saved without it), so signing it out stops them too.
 */
export const syncPush = () => {
  registration()
    .then((reg) => reg?.pushManager.getSubscription())
    .then((sub) => sub && api.subscribePush(sub.toJSON()))
    .catch(() => {});
};

/** Whether Neko's notifications come to this device. */
export const usePushState = () => {
  const [state, setState] = useState<PushState>("loading");
  useEffect(() => {
    let gone = false;
    const read = async (): Promise<PushState> => {
      const reg = await registration();
      if (!reg) return "unsupported";
      if (Notification.permission === "denied") return "denied";
      return (await reg.pushManager.getSubscription()) ? "on" : "off";
    };
    read()
      .catch((): PushState => "unsupported")
      .then((s) => {
        if (!gone) setState(s);
      });
    return () => {
      gone = true;
    };
  }, []);
  return [state, useCallback((s: PushState) => setState(s), [])] as const;
};
