import { useEffect, useState } from "react";
import { Platform } from "react-native";
import * as FileSystemLegacy from "expo-file-system/legacy";

/** Estimated bytes/second while recording (hvc1 1080p + audio). */
const BYTES_PER_SEC_ESTIMATE = 550_000;
const LOW_STORAGE_MINUTES = 10;

export function useStorageMonitor() {
  const [storageInfo, setStorageInfo] = useState<{ freeBytes: number } | null>(null);

  useEffect(() => {
    if (Platform.OS === "web") return;
    let alive = true;
    const tick = () => {
      FileSystemLegacy.getFreeDiskStorageAsync()
        .then((bytes) => {
          if (alive && Number.isFinite(bytes)) setStorageInfo({ freeBytes: bytes });
        })
        .catch(() => {});
    };
    tick();
    const t = setInterval(tick, 10_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const storageMinutes =
    storageInfo && storageInfo.freeBytes > 0
      ? storageInfo.freeBytes / BYTES_PER_SEC_ESTIMATE / 60
      : null;
  const storageLow = storageMinutes !== null && storageMinutes < LOW_STORAGE_MINUTES;
  const storageText =
    storageMinutes === null
      ? null
      : storageMinutes >= 60
        ? `${Math.round(storageMinutes / 60)}h+ of recording space`
        : `~${Math.max(1, Math.round(storageMinutes))} min of recording space`;

  return { storageMinutes, storageLow, storageText };
}
