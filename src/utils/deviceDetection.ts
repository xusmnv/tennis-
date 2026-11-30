export type DeviceKind = "mobile" | "pc";

export const detectDeviceKind = (): DeviceKind => {
  if (typeof window === "undefined") return "pc";

  const coarsePointer =
    window.matchMedia?.("(pointer: coarse)").matches ?? false;
  const noHover = window.matchMedia?.("(hover: none)").matches ?? false;
  const mobileUA =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    );

  if (mobileUA || (coarsePointer && noHover)) {
    return "mobile";
  }
  if (coarsePointer && window.innerWidth <= 900) {
    return "mobile";
  }
  return "pc";
};
