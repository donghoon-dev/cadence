"use client";

import { useEffect } from "react";
import { loadAndBootstrapCloudDataAction } from "@/server/workout-actions";
import { hydrateCadenceStore, setCloudAccountStatus } from "@/lib/workout-store";

export function CloudSyncBridge() {
  useEffect(() => {
    let active = true;
    void loadAndBootstrapCloudDataAction()
      .then((res) => {
        if (!active) return;
        setCloudAccountStatus({
          configured: res.configured,
          signedIn: res.signedIn,
          email: res.email,
        });
        if (res.signedIn && res.snapshot) {
          hydrateCadenceStore(res.snapshot);
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);

  return null;
}
