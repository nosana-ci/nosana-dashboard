// Reference-counted document scroll lock shared across slide-out panels so a
// closed panel mounting or unmounting never unlocks a sibling open panel.
let activeLocks = 0;
let savedOverflow = "";

function acquireScrollLock() {
  if (typeof document === "undefined") return;
  if (activeLocks === 0) {
    savedOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
  }
  activeLocks += 1;
}

function releaseScrollLock() {
  if (typeof document === "undefined" || activeLocks === 0) return;
  activeLocks -= 1;
  if (activeLocks === 0) {
    document.documentElement.style.overflow = savedOverflow;
  }
}

/** Locks page scrolling while `isOpen` is true without disturbing sibling drawers. */
export function useBodyScrollLock(isOpen: Ref<boolean> | ComputedRef<boolean>) {
  let held = false;

  watch(
    isOpen,
    (open) => {
      if (open && !held) {
        acquireScrollLock();
        held = true;
      } else if (!open && held) {
        releaseScrollLock();
        held = false;
      }
    },
    { immediate: true },
  );

  onBeforeUnmount(() => {
    if (held) {
      releaseScrollLock();
      held = false;
    }
  });
}
