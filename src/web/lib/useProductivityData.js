"use client";

import { useEffect, useState } from "react";
import { useUser } from "@clerk/nextjs";
import { doc, getDoc } from "firebase/firestore";
import { db } from "./firebase";
import {
  mergeProductivityData,
  readStoredProductivityData,
} from "./productivityStorage";

export function useProductivityData() {
  const { isLoaded, isSignedIn, user } = useUser();
  const [data, setData] = useState({
    stats: {},
    sessions: [],
    loaded: false,
  });

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      const localData = readStoredProductivityData();
      if (cancelled) return;

      setData({ ...localData, loaded: false });

      if (!isLoaded || !isSignedIn || !user || !db) {
        if (!cancelled) setData({ ...localData, loaded: true });
        return;
      }

      try {
        const snapshot = await getDoc(doc(db, "users", user.id));
        const cloudData = snapshot.exists() ? snapshot.data() : {};
        const merged = mergeProductivityData(localData, {
          stats: cloudData.stats,
          sessions: cloudData.sessions,
        });

        if (!cancelled) setData({ ...merged, loaded: true });
      } catch (error) {
        console.warn("Could not load cloud productivity data:", error);
        if (!cancelled) setData({ ...localData, loaded: true });
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [isLoaded, isSignedIn, user]);

  return data;
}
