"use client";

import { useEffect } from "react";
import {
  hydrateCadenceStore,
  setCloudAccountStatus,
} from "@/lib/workout-store";
import { loadAndBootstrapCloudDataAction } from "@/server/workout-actions";

export function CloudSyncBridge() {
  useEffect(() => {
    let active = true;
    void loadAndBootstrapCloudDataAction()
      .then((res) => {
        if (!active) return;
        if (res.signedIn && res.snapshot) {
          hydrateCadenceStore(res.snapshot);
        }
        setCloudAccountStatus({
          configured: res.configured,
          signedIn: res.signedIn,
          email: res.email,
          hydrated: true,
        });
      })
      .catch(() => {
        if (!active) return;
        setCloudAccountStatus({
          configured: false,
          signedIn: false,
          email: null,
          hydrated: true,
        });
      });

    return () => {
      active = false;
    };
  }, []);

  return null;
}
