// ─── R1 University: shared mobile shell — public integration surface ───────
// Agent 1 owns this directory. Agents 2–5: import from here, never copy it.
// See docs/MOBILE_NAV_CONTRACT.md for layout boundaries and registration.

export { MobileBottomNav, MOBILE_NAV_HIDDEN_BODY_CLASS } from './MobileBottomNav';
export {
  MobileNavVisibilityProvider,
  useHideMobileBottomNav,
  useMobileBottomNavHidden,
} from './MobileNavVisibility';
export { MobileQuickSwitcher, type MobileQuickSwitcherProps } from './MobileQuickSwitcher';
export { MobileSearchSheet, type MobileSearchSheetProps } from './MobileSearchSheet';
