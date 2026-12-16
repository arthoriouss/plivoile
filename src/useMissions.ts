import { useEffect, useState } from "react";
import type { History, Mission } from "./history";

// The saved projects, most recent first; read again whenever `version`
// changes. Null while the list is read, or when it cannot be.
export function useMissions(store: History | null, version: number) {
  const [missions, setMissions] = useState<Mission[] | null>(null);
  useEffect(() => {
    if (!store) return;
    let live = true;
    store
      .list()
      .then(
        (r) =>
          live &&
          setMissions([...r.missions].sort((a, b) => b.updated - a.updated)),
      )
      .catch(() => live && setMissions(null));
    return () => {
      live = false;
    };
  }, [store, version]);
  return missions;
}
