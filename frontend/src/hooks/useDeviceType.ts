import { useSyncExternalStore } from "react";
const queries = [
  "(min-width:768px)",
  "(min-width:1024px)",
  "(pointer:coarse)",
].map((q) => matchMedia(q));
function subscribe(f: () => void) {
  queries.forEach((q) => q.addEventListener("change", f));
  return () => queries.forEach((q) => q.removeEventListener("change", f));
}
function read() {
  return queries.map((q) => Number(q.matches)).join("");
}
export function useDeviceType() {
  const flags = useSyncExternalStore(subscribe, read);
  return {
    mobile: flags[0] === "0",
    desktop: flags[1] === "1",
    coarse: flags[2] === "1",
  };
}
