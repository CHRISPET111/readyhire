"use client";
import { useCallback, useEffect, useState } from "react";

/** useState that persists to localStorage (browser only). The server never sees it. */
export function useLocal<T>(key: string, initial: T): [T, (v: T | ((p: T) => T)) => void, boolean] {
  const [value, setValue] = useState<T>(initial);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem("rh:" + key);
      if (raw !== null) setValue(JSON.parse(raw) as T);
    } catch {}
    setReady(true);
  }, [key]);
  const set = useCallback(
    (next: T | ((p: T) => T)) => {
      setValue((prev) => {
        const v = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
        try {
          localStorage.setItem("rh:" + key, JSON.stringify(v));
        } catch {}
        return v;
      });
    },
    [key],
  );
  return [value, set, ready];
}
